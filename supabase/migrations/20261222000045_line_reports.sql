-- =============================================================================
-- Daily close in LINE, and the shop's bot.
--
--  * The owner decides which chats get reports: a person or a group. Each entry
--    gives a one-time code; typing it in the chat links that chat. A chat that
--    was never linked gets nothing and the bot stays silent there.
--  * Per chat: which branches, whether to send at each branch's close, a daily
--    time for a round-up (with the branches not closed yet), whether the bot
--    answers questions, and whether sales (and cash over/short) are shown.
--  * Sales figures are off for every chat until the owner turns them on for that
--    chat: without it a chat only learns which branches have closed.
--  * Closing a day queues the messages here, so a close is never held up or
--    lost by LINE. The server sends them and a job retries what is left.
--  * The shop's own LINE OA sends and pays. Its channel secret (webhook
--    signature) is kept in Vault like the token: set or removed, never read back.
-- =============================================================================

alter table public.line_settings
  add column bot_secret_id uuid,
  add column secret_set_at timestamptz,
  add check ((bot_secret_id is null) = (secret_set_at is null));
grant select (secret_set_at) on public.line_settings to authenticated;

create or replace function public.save_line_secret(p_tenant uuid, p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.update')) then
    raise exception 'เฉพาะเจ้าของร้านตั้งค่า LINE ได้' using errcode = 'PT403';
  end if;
  insert into public.line_settings (tenant_id) values (p_tenant) on conflict (tenant_id) do nothing;
  select bot_secret_id into v_id from public.line_settings where tenant_id = p_tenant for update;
  if p_secret is null then
    update public.line_settings set bot_secret_id = null, secret_set_at = null, updated_at = now() where tenant_id = p_tenant;
    delete from vault.secrets where id = v_id;
    return;
  end if;
  if p_secret !~ '^[0-9a-f]{32}$' then
    raise exception 'Channel secret ไม่ถูกต้อง ต้องเป็นตัวเลขและ a-f รวม 32 ตัว' using errcode = 'P0001';
  end if;
  if v_id is null then
    v_id := vault.create_secret(p_secret, 'line_bot_secret:' || p_tenant);
  else
    perform vault.update_secret(v_id, p_secret);
  end if;
  update public.line_settings set bot_secret_id = v_id, secret_set_at = now(), updated_at = now() where tenant_id = p_tenant;
end $$;

create or replace function app.drop_line_bot_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.bot_secret_id;
  return old;
end $$;
create trigger drop_bot_secret after delete on public.line_settings
  for each row when (old.bot_secret_id is not null) execute function app.drop_line_bot_secret();

create or replace function public.line_bot_secret(p_tenant uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from public.line_settings l
    join vault.decrypted_secrets s on s.id = l.bot_secret_id
   where l.tenant_id = p_tenant
$$;

-- -----------------------------------------------------------------------------
-- Chats
-- -----------------------------------------------------------------------------
create table public.line_chats (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  label           text not null check (length(label) between 1 and 60),
  -- Known once linked. LINE's id of the person or group; not readable by clients.
  kind            text check (kind in ('user', 'group')),
  line_id         text check (line_id ~ '^[UCR][0-9a-f]{32}$'),
  linked_at       timestamptz,
  link_code       text unique check (link_code ~ '^[A-Z0-9]{8}$'),
  code_expires_at timestamptz,
  all_branches    boolean not null default true,
  on_close        boolean not null default true,
  -- Thai time. Before 06:00 it reports the day before.
  daily_at        time,
  answers         boolean not null default true,
  -- Sales figures and best sellers. Everyone in the chat sees them, so never by default.
  show_sales      boolean not null default false,
  show_cash       boolean not null default false,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (id, tenant_id),
  unique (tenant_id, line_id),
  check ((line_id is null) = (linked_at is null) and (line_id is null) = (kind is null)),
  check ((link_code is null) = (code_expires_at is null)),
  check (show_sales or not show_cash)
);
create index on public.line_chats (created_by);

create table public.line_chat_branches (
  chat_id   uuid not null,
  branch_id uuid not null,
  tenant_id uuid not null,
  primary key (chat_id, branch_id),
  foreign key (chat_id, tenant_id) references public.line_chats (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.line_chat_branches (branch_id);

create table public.line_reports (
  -- Also LINE's retry key: a repeated send is never delivered twice.
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  chat_id       uuid not null,
  kind          text not null check (kind in ('close', 'daily', 'test')),
  business_date date not null,
  day_close_id  uuid references public.day_closes (id) on delete cascade,
  status        text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts      int not null default 0,
  error         text,
  created_at    timestamptz not null default now(),
  taken_at      timestamptz,
  sent_at       timestamptz,
  foreign key (chat_id, tenant_id) references public.line_chats (id, tenant_id) on delete cascade,
  check ((kind = 'close') = (day_close_id is not null))
);
create unique index line_reports_close on public.line_reports (chat_id, day_close_id) where kind = 'close';
create unique index line_reports_daily on public.line_reports (chat_id, business_date) where kind = 'daily';
create index line_reports_waiting on public.line_reports (created_at) where status in ('queued', 'sending');
create index on public.line_reports (chat_id, created_at desc);
create index on public.line_reports (day_close_id);

alter table public.line_chats enable row level security;
alter table public.line_chat_branches enable row level security;
alter table public.line_reports enable row level security;
create policy "owner reads" on public.line_chats for select to authenticated using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')));
create policy "owner reads" on public.line_chat_branches for select to authenticated using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')));
create policy "owner reads" on public.line_reports for select to authenticated using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')));
revoke all on public.line_chats, public.line_chat_branches, public.line_reports from anon, authenticated;
grant select (id, tenant_id, label, kind, linked_at, link_code, code_expires_at, all_branches, on_close, daily_at, answers, show_sales, show_cash, created_at)
  on public.line_chats to authenticated;
grant select on public.line_chat_branches, public.line_reports to authenticated;

-- 8 characters without look-alikes, valid for 15 minutes.
create or replace function app.new_line_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1), '')
    from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i
$$;

-- Add (p_id null) or change a chat. Returns its id; a new one also gets a code.
create or replace function public.save_line_chat(
  p_tenant uuid, p_id uuid, p_label text, p_branches uuid[], p_on_close boolean, p_daily_at time,
  p_answers boolean, p_show_sales boolean, p_show_cash boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.update')) then
    raise exception 'เฉพาะเจ้าของร้านตั้งผู้รับสรุปยอดได้' using errcode = 'PT403';
  end if;
  if coalesce(trim(p_label), '') = '' then
    raise exception 'ตั้งชื่อผู้รับหรือกลุ่ม' using errcode = 'P0001';
  end if;
  if p_branches is not null and (cardinality(p_branches) = 0 or exists (
       select 1 from unnest(p_branches) x where not exists (select 1 from public.branches b where b.id = x and b.tenant_id = p_tenant))) then
    raise exception 'เลือกอย่างน้อย 1 สาขาของร้าน' using errcode = 'P0001';
  end if;
  if v_id is null then
    perform 1 from public.tenants where id = p_tenant for update;
    if (select count(*) from public.line_chats where tenant_id = p_tenant) >= 30 then
      raise exception 'เพิ่มผู้รับได้ไม่เกิน 30 รายการ' using errcode = 'P0001';
    end if;
    insert into public.line_chats (tenant_id, label, all_branches, on_close, daily_at, answers, show_sales, show_cash, created_by, link_code, code_expires_at)
    values (p_tenant, left(trim(p_label), 60), p_branches is null, p_on_close, p_daily_at, p_answers, p_show_sales, p_show_sales and p_show_cash, auth.uid(),
            app.new_line_code(), now() + interval '15 minutes')
    returning id into v_id;
  else
    update public.line_chats
       set label = left(trim(p_label), 60), all_branches = p_branches is null, on_close = p_on_close, daily_at = p_daily_at,
           answers = p_answers, show_sales = p_show_sales, show_cash = p_show_sales and p_show_cash
     where id = v_id and tenant_id = p_tenant;
    if not found then raise exception 'ไม่พบผู้รับ' using errcode = 'PT404'; end if;
    delete from public.line_chat_branches where chat_id = v_id;
  end if;
  insert into public.line_chat_branches (chat_id, branch_id, tenant_id)
    select distinct v_id, x, p_tenant from unnest(p_branches) x;
  return v_id;
end $$;

-- The chat, when the caller owns its shop.
create or replace function app.own_line_chat(p_chat uuid) returns public.line_chats
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.line_chats;
begin
  select * into c from public.line_chats where id = p_chat and tenant_id in (select app.my_brand_tenant_ids('tenant.update'));
  if not found then raise exception 'ไม่พบผู้รับ' using errcode = 'PT404'; end if;
  return c;
end $$;

-- A fresh code. The chat linked before stops getting reports at once.
create or replace function public.renew_line_code(p_chat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.line_chats := app.own_line_chat(p_chat);
begin
  update public.line_chats set link_code = app.new_line_code(), code_expires_at = now() + interval '15 minutes',
         line_id = null, kind = null, linked_at = null
   where id = c.id;
  delete from public.line_reports where chat_id = c.id and status = 'queued';
end $$;

create or replace function public.remove_line_chat(p_chat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.line_chats := app.own_line_chat(p_chat);
begin
  delete from public.line_chats where id = c.id;
end $$;

create or replace function public.queue_line_test(p_chat uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c    public.line_chats := app.own_line_chat(p_chat);
  v_id uuid;
begin
  if c.line_id is null then raise exception 'เชื่อมแชทก่อนส่งทดสอบ' using errcode = 'P0001'; end if;
  if exists (select 1 from public.line_reports where chat_id = c.id and kind = 'test' and created_at > now() - interval '30 seconds') then
    raise exception 'เพิ่งส่งทดสอบไป รอสักครู่แล้วลองใหม่' using errcode = 'P0001';
  end if;
  insert into public.line_reports (tenant_id, chat_id, kind, business_date)
  values (c.tenant_id, c.id, 'test', (now() at time zone 'Asia/Bangkok')::date) returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Queueing
-- -----------------------------------------------------------------------------
create or replace function app.queue_close_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.line_reports (tenant_id, chat_id, kind, business_date, day_close_id)
  select c.tenant_id, c.id, 'close', new.business_date, new.id
    from public.line_chats c join public.line_settings l on l.tenant_id = c.tenant_id and l.message_secret_id is not null
   where c.tenant_id = new.tenant_id and c.line_id is not null and c.on_close
     and (c.all_branches or exists (select 1 from public.line_chat_branches b where b.chat_id = c.id and b.branch_id = new.branch_id));
  return null;
end $$;
create trigger queue_line_reports after insert on public.day_closes for each row execute function app.queue_close_reports();

-- Round-ups whose time came in the last 2 hours; each chat gets one per date.
create or replace function public.queue_daily_line_reports() returns int
language sql security definer set search_path = '' as $$
  with t as (select now() at time zone 'Asia/Bangkok' as local),
  due as (
    select c.id, c.tenant_id, c.daily_at, c.linked_at, t.local,
           t.local::date + c.daily_at - case when c.daily_at > t.local::time then interval '1 day' else interval '0' end as at
      from public.line_chats c cross join t
      join public.line_settings l on l.tenant_id = c.tenant_id and l.message_secret_id is not null
     where c.line_id is not null and c.daily_at is not null),
  ins as (
    insert into public.line_reports (tenant_id, chat_id, kind, business_date)
    select tenant_id, id, 'daily', at::date - case when daily_at < time '06:00' then 1 else 0 end
      from due where local - at < interval '2 hours' and linked_at at time zone 'Asia/Bangkok' <= at
    on conflict do nothing returning 1)
  select count(*)::int from ins
$$;

-- -----------------------------------------------------------------------------
-- What a chat may see
-- -----------------------------------------------------------------------------
create or replace function app.line_chat_branch_ids(c public.line_chats) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select b.id from public.branches b
   where b.tenant_id = c.tenant_id
     and (c.all_branches or exists (select 1 from public.line_chat_branches x where x.chat_id = c.id and x.branch_id = b.id))
$$;

-- A day at the chat's branches: recorded totals where closed, running totals where not.
-- Every figure is null unless the owner lets this chat see sales.
-- p_date null: today; p_day_close marks the branch the message is about.
create or replace function public.line_report_data(p_chat uuid, p_date date default null, p_day_close uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c      public.line_chats;
  v_date date := coalesce(p_date, (now() at time zone 'Asia/Bangkok')::date);
begin
  select * into c from public.line_chats where id = p_chat and line_id is not null;
  if not found then return null; end if;
  return (
    select jsonb_build_object(
      'date', v_date, 'showSales', c.show_sales, 'showCash', c.show_cash,
      'branches', coalesce(jsonb_agg(jsonb_build_object(
         'name', b.name, 'closed', d.id is not null, 'focus', d.id is not null and d.id = p_day_close,
         'sales', case when c.show_sales then coalesce(d.payments_total, (t.j ->> 'paymentsTotal')::numeric) end,
         'bills', case when c.show_sales then coalesce(d.bills_count, (t.j ->> 'billsCount')::int) end,
         'discounts', case when c.show_sales then coalesce(d.discounts_total, (t.j ->> 'discountsTotal')::numeric) end,
         'voids', case when c.show_sales then coalesce(d.voids_count, (t.j ->> 'voidsCount')::int) end,
         'byMethod', case when c.show_sales then coalesce(d.totals_by_method, t.j -> 'byMethod') end,
         'cashDifference', case when c.show_cash then d.cash_difference end) order by b.name, b.id), '[]'::jsonb))
      from public.branches b
      left join public.day_closes d on d.branch_id = b.id and d.business_date = v_date
      left join lateral (select app.day_totals(b.id, v_date) as j where c.show_sales and d.id is null) t on true
     where b.id in (select app.line_chat_branch_ids(c)) and (b.active or d.id is not null));
end $$;

-- Best sellers of a day (Thai time) at the chat's branches. Null: this chat may not see sales.
create or replace function public.line_top_items(p_chat uuid, p_limit int default 5) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.line_chats where id = p_chat and show_sales)
              then coalesce(jsonb_agg(jsonb_build_object('name', name, 'qty', qty) order by qty desc, name), '[]'::jsonb) end
    from (
      select i.name, sum(i.qty) as qty
        from public.line_chats c
        join public.order_items i on i.tenant_id = c.tenant_id and i.branch_id in (select app.line_chat_branch_ids(c))
       where c.id = p_chat and c.line_id is not null and c.show_sales and i.status <> 'voided'
         and i.created_at >= date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'
       group by i.name order by sum(i.qty) desc, i.name limit least(greatest(p_limit, 1), 20)) x
$$;

-- -----------------------------------------------------------------------------
-- The bot (service role, after the webhook's signature was checked)
-- -----------------------------------------------------------------------------

-- Link the chat a code was typed in. Null: wrong, used or expired code.
create or replace function public.link_line_chat(p_tenant uuid, p_code text, p_kind text, p_line_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.line_chats;
begin
  select * into c from public.line_chats
   where tenant_id = p_tenant and link_code = upper(p_code) and code_expires_at > now() for update;
  if not found then return null; end if;
  if exists (select 1 from public.line_chats where tenant_id = p_tenant and line_id = p_line_id) then
    return jsonb_build_object('already', true);
  end if;
  update public.line_chats set kind = p_kind, line_id = p_line_id, linked_at = now(), link_code = null, code_expires_at = null
   where id = c.id;
  return jsonb_build_object('already', false, 'label', c.label, 'showSales', c.show_sales);
end $$;

-- The linked chat the bot may answer in, else null.
create or replace function public.line_chat_answering(p_tenant uuid, p_line_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'showSales', c.show_sales) from public.line_chats c join public.tenants t on t.id = c.tenant_id
   where c.tenant_id = p_tenant and c.line_id = p_line_id and c.answers and t.status in ('trial', 'active')
$$;

-- The bot was removed from the group, or blocked: forget the chat's LINE id.
create or replace function public.line_chat_left(p_tenant uuid, p_line_id text) returns void
language sql security definer set search_path = '' as $$
  update public.line_chats set line_id = null, kind = null, linked_at = null where tenant_id = p_tenant and line_id = p_line_id
$$;

-- -----------------------------------------------------------------------------
-- Sending (service role)
-- -----------------------------------------------------------------------------

-- The next messages to send, oldest first: those of one close or one test, or any.
-- A send whose server died is taken again after 2 minutes. News older than 12 hours is dropped.
create or replace function public.take_line_reports(p_limit int, p_day_close uuid default null, p_report uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  batch jsonb;
begin
  update public.line_reports r set status = 'failed', error = case when c.line_id is null then 'unlinked' else coalesce(r.error, 'too_late') end
    from public.line_chats c
   where c.id = r.chat_id and r.status in ('queued', 'sending')
     and (c.line_id is null or r.attempts >= 20 or r.created_at < now() - interval '12 hours')
     and (r.status = 'queued' or r.taken_at < now() - interval '2 minutes');
  with picked as (
    select r.id from public.line_reports r join public.tenants t on t.id = r.tenant_id and t.status in ('trial', 'active')
     where (r.status = 'queued' or (r.status = 'sending' and r.taken_at < now() - interval '2 minutes'))
       and (p_day_close is null or r.day_close_id = p_day_close) and (p_report is null or r.id = p_report)
     order by r.attempts, r.created_at, r.id
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
       for update of r skip locked),
  taken as (
    update public.line_reports r set status = 'sending', taken_at = now(), attempts = attempts + 1
      from picked where picked.id = r.id returning r.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'tenantId', t.tenant_id, 'chatId', t.chat_id, 'to', c.line_id,
                                               'kind', t.kind, 'date', t.business_date, 'dayCloseId', t.day_close_id)), '[]'::jsonb)
    into batch from taken t join public.line_chats c on c.id = t.chat_id;
  return batch;
end $$;

create or replace function public.finish_line_reports(p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.line_reports s
     set status = r.status, error = left(r.error, 100), sent_at = case when r.status = 'sent' then now() end
    from jsonb_to_recordset(p_results) as r(id uuid, status text, error text)
   where s.id = r.id and s.status = 'sending' and r.status in ('sent', 'failed', 'queued')
$$;

revoke execute on function app.drop_line_bot_secret, app.new_line_code, app.own_line_chat, app.queue_close_reports,
  app.line_chat_branch_ids from public, anon, authenticated;
revoke execute on function public.save_line_secret, public.save_line_chat, public.renew_line_code, public.remove_line_chat,
  public.queue_line_test from public, anon;
grant execute on function public.save_line_secret, public.save_line_chat, public.renew_line_code, public.remove_line_chat,
  public.queue_line_test to authenticated;
revoke execute on function public.line_bot_secret, public.queue_daily_line_reports, public.line_report_data, public.line_top_items,
  public.link_line_chat, public.line_chat_answering, public.line_chat_left, public.take_line_reports, public.finish_line_reports
  from public, anon, authenticated;
grant execute on function public.line_bot_secret, public.queue_daily_line_reports, public.line_report_data, public.line_top_items,
  public.link_line_chat, public.line_chat_answering, public.line_chat_left, public.take_line_reports, public.finish_line_reports
  to service_role;
