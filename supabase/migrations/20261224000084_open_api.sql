-- Connections to other systems, set up by the shop's owner:
--   api_keys           read-only keys for the shop's branches, menu and closed bills
--   webhook_endpoints  addresses told when a bill is paid or cancelled, or a day is closed
-- Nothing about customers goes out either way (names, phones, members, tax invoice buyers, payment references).
-- Only the owner themselves may set these up: a key would outlive a setup team's borrowed access.

create table public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  branch_id    uuid, -- null: every branch
  name         text not null check (char_length(trim(name)) between 1 and 60),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  tail         text not null check (char_length(tail) = 4), -- the key's last characters, to tell keys apart
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.api_keys (tenant_id);
create index on public.api_keys (branch_id, tenant_id) where branch_id is not null;
create index on public.api_keys (created_by) where created_by is not null;

create table public.webhook_endpoints (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  branch_id  uuid,
  url        text not null check (char_length(url) between 10 and 500),
  events     text[] not null check (cardinality(events) > 0 and events <@ array['bill.paid', 'bill.voided', 'day.closed']),
  secret_id  uuid not null, -- vault.secrets
  active     boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.webhook_endpoints (tenant_id);
create index on public.webhook_endpoints (branch_id, tenant_id) where branch_id is not null;
create index on public.webhook_endpoints (created_by) where created_by is not null;

create table public.webhook_deliveries (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  endpoint_id uuid not null,
  event       text not null check (event in ('bill.paid', 'bill.voided', 'day.closed', 'ping')),
  subject_id  uuid, -- the bill or day close
  status      text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts    int not null default 0,
  next_at     timestamptz not null default now(),
  taken_at    timestamptz,
  http_status int,
  error       text check (char_length(error) <= 100),
  created_at  timestamptz not null default clock_timestamp(),
  sent_at     timestamptz,
  foreign key (endpoint_id, tenant_id) references public.webhook_endpoints (id, tenant_id) on delete cascade
);
create index on public.webhook_deliveries (endpoint_id, created_at desc);
create index on public.webhook_deliveries (next_at) where status in ('queued', 'sending');
create index on public.webhook_deliveries (created_at);

-- Reached through the functions below only.
alter table public.api_keys enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;
revoke all on public.api_keys, public.webhook_endpoints, public.webhook_deliveries from anon, authenticated;

create function app.drop_webhook_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end $$;
create trigger drop_secret after delete on public.webhook_endpoints for each row execute function app.drop_webhook_secret();

-- ---------------------------------------------------------------------------
-- The owner's page
-- ---------------------------------------------------------------------------
create function app.assert_owner(p_tenant uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or not app.is_owner(p_tenant) then
    raise exception 'เฉพาะเจ้าของร้านเท่านั้น' using errcode = 'PT403';
  end if;
end $$;

create function app.assert_own_branch(p_tenant uuid, p_branch uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_branch is not null and not exists (select 1 from public.branches where id = p_branch and tenant_id = p_tenant) then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
end $$;

create function public.create_api_key(p_tenant uuid, p_branch uuid, p_name text, p_token_hash text, p_tail text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.assert_owner(p_tenant);
  perform app.assert_own_branch(p_tenant, p_branch);
  perform 1 from public.tenants where id = p_tenant for update; -- one at a time, so the limit holds
  if (select count(*) from public.api_keys where tenant_id = p_tenant and revoked_at is null) >= 10 then
    raise exception 'มีคีย์ที่ใช้อยู่ครบ 10 คีย์แล้ว เพิกถอนคีย์ที่ไม่ใช้ก่อน' using errcode = 'P0001';
  end if;
  insert into public.api_keys (tenant_id, branch_id, name, token_hash, tail, created_by)
  values (p_tenant, p_branch, trim(p_name), p_token_hash, p_tail, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create function public.revoke_api_key(p_key uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := (select tenant_id from public.api_keys where id = p_key);
begin
  perform app.assert_owner(v_tenant);
  update public.api_keys set revoked_at = coalesce(revoked_at, now()) where id = p_key;
end $$;

create function public.create_webhook(p_tenant uuid, p_branch uuid, p_url text, p_events text[], p_secret text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid();
begin
  perform app.assert_owner(p_tenant);
  perform app.assert_own_branch(p_tenant, p_branch);
  perform 1 from public.tenants where id = p_tenant for update;
  if (select count(*) from public.webhook_endpoints where tenant_id = p_tenant) >= 5 then
    raise exception 'ตั้งปลายทางได้ไม่เกิน 5 แห่ง' using errcode = 'P0001';
  end if;
  if coalesce(char_length(p_secret), 0) < 32 then
    raise exception 'รหัสลงลายเซ็นสั้นเกินไป' using errcode = 'P0001';
  end if;
  insert into public.webhook_endpoints (id, tenant_id, branch_id, url, events, secret_id, created_by)
  values (v_id, p_tenant, p_branch, p_url, (select array_agg(distinct e) from unnest(p_events) e), vault.create_secret(p_secret, 'webhook:' || v_id), auth.uid());
  return v_id;
end $$;

create function app.own_webhook(p_endpoint uuid) returns public.webhook_endpoints
language plpgsql stable security definer set search_path = '' as $$
declare w public.webhook_endpoints;
begin
  select * into w from public.webhook_endpoints where id = p_endpoint;
  perform app.assert_owner(w.tenant_id);
  return w;
end $$;

create function public.set_webhook_active(p_endpoint uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.webhook_endpoints := app.own_webhook(p_endpoint);
begin
  update public.webhook_endpoints set active = p_active where id = w.id;
end $$;

create function public.delete_webhook(p_endpoint uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.webhook_endpoints := app.own_webhook(p_endpoint);
begin
  delete from public.webhook_endpoints where id = w.id;
end $$;

-- A trial message, or a failed one once more.
create function public.test_webhook(p_endpoint uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  w    public.webhook_endpoints := app.own_webhook(p_endpoint);
  v_id uuid;
begin
  if (select count(*) from public.webhook_deliveries where endpoint_id = w.id and event = 'ping' and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'ทดสอบบ่อยเกินไป ลองใหม่ในอีก 1 ชั่วโมง' using errcode = 'PT429';
  end if;
  insert into public.webhook_deliveries (tenant_id, endpoint_id, event) values (w.tenant_id, w.id, 'ping') returning id into v_id;
  return v_id;
end $$;

create function public.resend_webhook(p_delivery uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.webhook_endpoints := app.own_webhook((select endpoint_id from public.webhook_deliveries where id = p_delivery));
begin
  update public.webhook_deliveries set status = 'queued', attempts = 0, next_at = now(), error = null, http_status = null
   where id = p_delivery and endpoint_id = w.id and status = 'failed';
end $$;

create function public.connections(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_owner(p_tenant);
  return jsonb_build_object(
    'keys', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'tail', k.tail, 'branchId', k.branch_id, 'createdAt', k.created_at,
                                                          'lastUsedAt', k.last_used_at, 'revokedAt', k.revoked_at) order by k.revoked_at is not null, k.created_at desc)
                        from public.api_keys k where k.tenant_id = p_tenant and (k.revoked_at is null or k.revoked_at > now() - interval '30 days')), '[]'),
    'webhooks', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'url', w.url, 'events', w.events, 'branchId', w.branch_id, 'active', w.active, 'createdAt', w.created_at,
                 'deliveries', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'event', d.event, 'status', d.status, 'attempts', d.attempts, 'httpStatus', d.http_status,
                                                                            'error', d.error, 'createdAt', d.created_at, 'nextAt', d.next_at) order by d.created_at desc)
                                            from (select * from public.webhook_deliveries x where x.endpoint_id = w.id order by x.created_at desc limit 10) d), '[]')) order by w.created_at)
                            from public.webhook_endpoints w where w.tenant_id = p_tenant), '[]'));
end $$;

-- ---------------------------------------------------------------------------
-- What goes out
-- ---------------------------------------------------------------------------
create function app.open_bill(p_bill uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'branch_id', b.branch_id, 'status', b.status, 'place', s.label,
    'opened_at', b.opened_at, 'closed_at', b.closed_at, 'voided_at', b.voided_at,
    'subtotal', b.subtotal, 'discount', b.discount, 'service_charge', b.service_charge, 'vat', b.vat, 'total', b.total,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('menu_item_id', i.menu_item_id, 'name', l.description, 'kind', l.kind, 'qty', l.qty,
                                                           'unit_price', l.unit_price, 'amount', l.amount) order by l.description, l.id)
                         from public.bill_lines l left join public.order_items i on i.id = l.order_item_id where l.bill_id = b.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount, 'paid_at', p.confirmed_at) order by p.created_at, p.id)
                            from public.payments p where p.bill_id = b.id and p.status = 'confirmed'), '[]'))
    from public.bills b left join public.table_sessions s on s.id = b.session_id where b.id = p_bill
$$;

create function app.open_day(p_close uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'branch_id', c.branch_id, 'date', c.business_date, 'closed_at', c.closed_at, 'bills', c.bills_count,
                            'payments_total', c.payments_total, 'payments_by_method', c.totals_by_method, 'discounts_total', c.discounts_total,
                            'voids', c.voids_count, 'voids_total', c.voids_total, 'credit_notes_total', c.credit_notes_total)
    from public.day_closes c where c.id = p_close
$$;

-- ---------------------------------------------------------------------------
-- Reading with a key (service_role: the server hashes the key it was given)
-- ---------------------------------------------------------------------------
create function app.api_key(p_hash text) returns public.api_keys
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys;
begin
  select a.* into k from public.api_keys a join public.tenants t on t.id = a.tenant_id and t.status in ('trial', 'active')
   where a.token_hash = p_hash and a.revoked_at is null;
  if not found then
    raise exception 'API key ใช้ไม่ได้ (ผิด หรือถูกเพิกถอนแล้ว)' using errcode = 'PT401';
  end if;
  -- Once a minute is enough to show that it is in use.
  update public.api_keys set last_used_at = now() where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return k;
end $$;

create function public.api_shop(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return jsonb_build_object(
    'id', k.tenant_id, 'name', (select name from public.tenants where id = k.tenant_id),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'name', b.name, 'timezone', b.timezone, 'active', b.active) order by b.code)
                            from public.branches b where b.tenant_id = k.tenant_id and (k.branch_id is null or b.id = k.branch_id)), '[]'));
end $$;

create function public.api_menu(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'category', c.name, 'active', m.active, 'price', m.price,
                     'takeaway_price', m.takeaway_price, 'delivery_price', m.delivery_price,
                     -- Where a branch differs from the brand.
                     'branches', coalesce((select jsonb_agg(jsonb_build_object('branch_id', o.branch_id, 'price', o.price, 'available', coalesce(o.available, true) and o.sold_out_on is distinct from app.branch_today(o.branch_id)) order by o.branch_id)
                                             from public.menu_item_branch_overrides o where o.menu_item_id = m.id and (k.branch_id is null or o.branch_id = k.branch_id)), '[]'))
                     order by c.sort, c.name, m.sort, m.name)
      from public.menu_items m left join public.menu_categories c on c.id = m.category_id where m.tenant_id = k.tenant_id), '[]');
end $$;

create index bills_open_api on public.bills (tenant_id, closed_at, id) where closed_at is not null;

-- Closed bills, oldest first, a page at a time: after (p_after_at, p_after_id), closed in [p_since, p_until).
create function public.api_bills(p_hash text, p_branch uuid, p_since timestamptz, p_until timestamptz, p_after_at timestamptz, p_after_id uuid, p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k       public.api_keys := app.api_key(p_hash);
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if p_branch is not null then
    perform app.assert_own_branch(k.tenant_id, p_branch);
    if k.branch_id is not null and k.branch_id <> p_branch then
      raise exception 'คีย์นี้ใช้กับสาขานี้ไม่ได้' using errcode = 'PT403';
    end if;
  end if;
  return (
    with page as (
      select b.id, b.closed_at from public.bills b
       where b.tenant_id = k.tenant_id and b.closed_at is not null and b.status in ('paid', 'voided')
         and b.closed_at >= p_since and b.closed_at < coalesce(p_until, 'infinity')
         and (p_after_at is null or (b.closed_at, b.id) > (p_after_at, p_after_id))
         and (coalesce(p_branch, k.branch_id) is null or b.branch_id = coalesce(p_branch, k.branch_id))
       order by b.closed_at, b.id limit v_limit + 1
    ), shown as (select * from page order by closed_at, id limit v_limit)
    select jsonb_build_object(
      'bills', coalesce((select jsonb_agg(app.open_bill(s.id) order by s.closed_at, s.id) from shown s), '[]'),
      'next', case when (select count(*) from page) > v_limit
                   then (select jsonb_build_object('at', s.closed_at, 'id', s.id) from shown s order by s.closed_at desc, s.id desc limit 1) end));
end $$;

-- ---------------------------------------------------------------------------
-- Webhooks: queued with the sale itself, sent after it
-- ---------------------------------------------------------------------------
create function app.queue_webhooks(p_tenant uuid, p_branch uuid, p_event text, p_subject uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.webhook_deliveries (tenant_id, endpoint_id, event, subject_id)
  select w.tenant_id, w.id, p_event, p_subject from public.webhook_endpoints w
   where w.tenant_id = p_tenant and w.active and p_event = any (w.events) and (w.branch_id is null or w.branch_id = p_branch)
$$;

create function app.bill_webhooks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.queue_webhooks(new.tenant_id, new.branch_id, 'bill.' || new.status, new.id);
  return null;
end $$;
create trigger bill_paid_webhook after update of status on public.bills for each row
  when (new.status = 'paid' and old.status is distinct from new.status) execute function app.bill_webhooks();
create trigger bill_voided_webhook after update of status on public.bills for each row
  when (new.status = 'voided' and old.status = 'paid') execute function app.bill_webhooks();

create function app.day_webhooks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.queue_webhooks(new.tenant_id, new.branch_id, 'day.closed', new.id);
  return null;
end $$;
create trigger day_closed_webhook after insert on public.day_closes for each row execute function app.day_webhooks();

-- Messages whose time has come, for this caller alone. One whose sender died is taken again after 2 minutes.
create function public.take_webhooks(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare batch jsonb;
begin
  with picked as (
    select d.id from public.webhook_deliveries d
      join public.webhook_endpoints w on w.id = d.endpoint_id and w.active
     where d.next_at <= now() and (d.status = 'queued' or (d.status = 'sending' and d.taken_at < now() - interval '2 minutes'))
     order by d.next_at limit least(greatest(coalesce(p_limit, 20), 1), 100)
       for update of d skip locked
  ), taken as (
    update public.webhook_deliveries d set status = 'sending', taken_at = now(), attempts = d.attempts + 1 from picked where picked.id = d.id returning d.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'url', w.url, 'secret', s.decrypted_secret, 'event', t.event, 'at', t.created_at,
                            'data', case t.event when 'ping' then '{}'::jsonb when 'day.closed' then app.open_day(t.subject_id) else app.open_bill(t.subject_id) end)), '[]')
    into batch
    from taken t join public.webhook_endpoints w on w.id = t.endpoint_id join vault.decrypted_secrets s on s.id = w.secret_id;
  return batch;
end $$;

-- p_results: [{id, status: http status or null, error}]. Tries again after 1 and 5 minutes, half an hour, 2 and 12 hours, then gives up.
create function public.finish_webhooks(p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    update public.webhook_deliveries d
       set http_status = x.status, error = left(x.error, 100),
           sent_at = case when x.status between 200 and 299 then now() end,
           status = case when x.status between 200 and 299 then 'sent' when d.event = 'ping' or d.attempts >= 6 then 'failed' else 'queued' end,
           next_at = now() + (array['1 minute', '5 minutes', '30 minutes', '2 hours', '12 hours', '0'])[least(d.attempts, 6)]::interval
      from jsonb_to_recordset(p_results) as x(id uuid, status int, error text)
     where d.id = x.id and d.status = 'sending'
    returning d.tenant_id, d.endpoint_id, d.event, d.status
  loop
    -- The owner hears once a day at most.
    if r.status = 'failed' and r.event <> 'ping' and not exists (
      select 1 from public.notifications n where n.tenant_id = r.tenant_id and n.kind = 'webhook_failed' and n.created_at > now() - interval '1 day') then
      perform app.notify_owners(r.tenant_id, 'webhook_failed', 'ส่งข้อมูลไปยังระบบที่เชื่อมไว้ไม่สำเร็จ',
        'ลองครบทุกรอบแล้ว ดูรายละเอียดและส่งใหม่ได้ที่หน้าเชื่อมระบบอื่น', format('/t/%s/connections', r.tenant_id));
    end if;
  end loop;
end $$;

create function public.purge_webhook_deliveries() returns int
language sql security definer set search_path = '' as $$
  with gone as (delete from public.webhook_deliveries where created_at < now() - interval '30 days' returning 1)
  select count(*)::int from gone
$$;

revoke execute on function app.drop_webhook_secret(), app.assert_owner(uuid), app.assert_own_branch(uuid, uuid), app.own_webhook(uuid), app.open_bill(uuid), app.open_day(uuid),
  app.api_key(text), app.queue_webhooks(uuid, uuid, text, uuid), app.bill_webhooks(), app.day_webhooks(),
  public.create_api_key(uuid, uuid, text, text, text), public.revoke_api_key(uuid), public.create_webhook(uuid, uuid, text, text[], text),
  public.set_webhook_active(uuid, boolean), public.delete_webhook(uuid), public.test_webhook(uuid), public.resend_webhook(uuid), public.connections(uuid),
  public.api_shop(text), public.api_menu(text), public.api_bills(text, uuid, timestamptz, timestamptz, timestamptz, uuid, int),
  public.take_webhooks(int), public.finish_webhooks(jsonb), public.purge_webhook_deliveries() from public, anon, authenticated;
grant execute on function public.create_api_key(uuid, uuid, text, text, text), public.revoke_api_key(uuid), public.create_webhook(uuid, uuid, text, text[], text),
  public.set_webhook_active(uuid, boolean), public.delete_webhook(uuid), public.test_webhook(uuid), public.resend_webhook(uuid), public.connections(uuid) to authenticated;
grant execute on function public.api_shop(text), public.api_menu(text), public.api_bills(text, uuid, timestamptz, timestamptz, timestamptz, uuid, int),
  public.take_webhooks(int), public.finish_webhooks(jsonb), public.purge_webhook_deliveries() to service_role;
