-- Print bridge: kitchen tickets and receipts on ESC/POS LAN printers
-- (requirement-form item 8).
--
-- Browsers (iPads included) cannot talk to a printer on port 9100, so the
-- database queues print jobs and a small bridge program running on any
-- always-on computer in the shop (apps/print-bridge) collects them over
-- HTTPS and sends ESC/POS to each printer's IP. Nothing in the shop needs to
-- be reachable from outside.
--
--  * Each order stored (POS or QR) queues one ticket per station whose
--    output is 'printer' or 'both' and has a printer address, when the
--    branch has a bridge. Items without a station go to the first station
--    by name, as on the POS.
--  * Receipts are queued from checkout for the branch's receipt printer.
--  * A bridge authenticates with a random token shown once; only its
--    SHA-256 is stored. Revoked bridges get nothing.

create table public.print_bridges (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  branch_id    uuid not null,
  name         text not null check (length(trim(name)) between 1 and 60),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.print_bridges (branch_id) where revoked_at is null;

alter table public.branches add column receipt_printer jsonb;

create type public.print_job_status as enum ('queued', 'printing', 'done', 'failed');

create table public.print_jobs (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  branch_id   uuid not null,
  kind        text not null check (kind in ('kitchen', 'receipt', 'test')),
  -- Printer at the time of queuing: {host, port, width (58|80), name}.
  target      jsonb not null,
  payload     jsonb not null,
  status      public.print_job_status not null default 'queued',
  attempts    int not null default 0,
  error       text,
  order_id    uuid,
  bill_id     uuid,
  created_at  timestamptz not null default now(),
  claimed_at  timestamptz,
  printed_at  timestamptz,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.print_jobs (branch_id, status, created_at);

alter table public.print_bridges enable row level security;
alter table public.print_jobs enable row level security;
revoke all on public.print_bridges from authenticated, anon;
-- Staff see their branch's print status; nobody writes directly.
create policy "branch staff read print jobs" on public.print_jobs for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read')) or branch_id in (select app.my_branch_ids('branch.settings')));
revoke insert, update, delete on public.print_jobs from authenticated, anon;

create trigger audit after insert or update or delete on public.print_bridges
  for each row execute function app.audit();

-- A printer address as stored: LAN host (IP or name), port, paper width.
create or replace function app.clean_printer(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  host  text := trim(coalesce(p ->> 'host', ''));
  port  int := coalesce((p ->> 'port')::int, 9100);
  width int := coalesce((p ->> 'width')::int, 80);
begin
  if p is null or host = '' then return null; end if;
  if host !~ '^[A-Za-z0-9.-]{1,253}$' then
    raise exception 'ที่อยู่เครื่องพิมพ์ไม่ถูกต้อง (ใส่ IP เช่น 192.168.1.50)';
  end if;
  if port not between 1 and 65535 then raise exception 'พอร์ตไม่ถูกต้อง'; end if;
  if width not in (58, 80) then raise exception 'กระดาษต้องเป็น 58 หรือ 80 มม.'; end if;
  return jsonb_build_object('kind', 'escpos-network', 'host', host, 'port', port, 'width', width);
end $$;

create or replace function app.has_print_bridge(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.print_bridges where branch_id = p_branch and revoked_at is null)
$$;

-- -----------------------------------------------------------------------------
-- Queuing
-- -----------------------------------------------------------------------------
create or replace function app.enqueue_kitchen_jobs(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o       public.orders;
  v_where text;
  v_first text;
begin
  select * into o from public.orders where id = p_order;
  if not found or not app.has_print_bridge(o.branch_id) then return; end if;

  -- "โต๊ะ T1" for a table; the counter label without its "#ref" (the ticket prints the ref itself).
  select coalesce(
           (select 'โต๊ะ ' || s.label from public.table_sessions s
             where s.id = o.session_id and exists (select 1 from public.table_session_tables t where t.session_id = s.id)),
           split_part(app.counter_label(o.channel, o.id), ' #', 1))
    into v_where;
  select key into v_first from public.kitchen_stations where branch_id = o.branch_id order by name, key limit 1;

  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, order_id)
  select o.tenant_id, o.branch_id, 'kitchen',
         st.printer || jsonb_build_object('name', st.name),
         jsonb_build_object(
           'station', st.name,
           'where', v_where,
           'orderRef', upper(right(replace(o.id::text, '-', ''), 4)),
           'at', o.created_at,
           'note', o.note,
           'items', jsonb_agg(jsonb_build_object('qty', i.qty, 'name', i.name, 'note', i.note) order by i.created_at, i.id)),
         o.id
    from public.order_items i
    join public.kitchen_stations st
      on st.branch_id = o.branch_id and st.key = coalesce(
           (select k.key from public.kitchen_stations k where k.branch_id = o.branch_id and k.key = i.station_key), v_first)
   where i.order_id = o.id and st.output in ('printer', 'both') and st.printer ->> 'host' is not null
   group by st.id, st.name, st.printer;
end $$;

-- A receipt or tax invoice for the branch's receipt printer. The cashier's
-- device formats it (it alone knows the cash change); the database checks
-- who is asking and which bill it belongs to.
create or replace function public.print_document(p_bill uuid, p_text text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b      public.bills;
  v_target jsonb;
  v_id   uuid;
begin
  select * into b from public.bills where id = p_bill;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.settle') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  select receipt_printer into v_target from public.branches where id = b.branch_id;
  if v_target is null or not app.has_print_bridge(b.branch_id) then
    raise exception 'สาขานี้ยังไม่ได้ตั้งเครื่องพิมพ์ใบเสร็จ' using errcode = 'P0001';
  end if;
  if length(coalesce(p_text, '')) not between 1 and 8000 then
    raise exception 'เอกสารยาวเกินไป' using errcode = 'P0001';
  end if;
  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, bill_id)
  values (b.tenant_id, b.branch_id, 'receipt', v_target || '{"name":"ใบเสร็จ"}', jsonb_build_object('text', p_text), b.id)
  returning id into v_id;
  return v_id;
end $$;

-- Where this branch prints receipts, for staff who take orders (null: the device's own printer).
create or replace function public.branch_receipt_printer(p_branch uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p_branch in (select app.my_branch_ids('order.read')) and app.has_print_bridge(p_branch)
              then (select jsonb_build_object('width', coalesce((receipt_printer ->> 'width')::int, 80))
                      from public.branches where id = p_branch and receipt_printer is not null)
         end
$$;

-- Does a bridge print this branch's kitchen tickets? (then the POS must not print them too)
create or replace function public.branch_prints_tickets(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_branch in (select app.my_branch_ids('order.read')) and app.has_print_bridge(p_branch)
$$;

-- -----------------------------------------------------------------------------
-- Setup (branch.settings)
-- -----------------------------------------------------------------------------
create or replace function app.assert_branch_settings(p_branch uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่าเครื่องพิมพ์ของสาขานี้' using errcode = 'PT403';
  end if;
  return v_tenant;
end $$;

create or replace function public.create_print_bridge(p_branch uuid, p_name text, p_token_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_branch_settings(p_branch);
  v_id     uuid;
begin
  insert into public.print_bridges (tenant_id, branch_id, name, token_hash, created_by)
  values (v_tenant, p_branch, trim(p_name), p_token_hash, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.revoke_print_bridge(p_bridge uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  select branch_id into v_branch from public.print_bridges where id = p_bridge;
  if v_branch is null then raise exception 'ไม่พบตัวเชื่อม' using errcode = 'PT404'; end if;
  perform app.assert_branch_settings(v_branch);
  update public.print_bridges set revoked_at = now() where id = p_bridge and revoked_at is null;
end $$;

create or replace function public.set_station_printer(p_station uuid, p_output public.station_output, p_printer jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  st public.kitchen_stations;
  v_printer jsonb := app.clean_printer(p_printer);
begin
  select * into st from public.kitchen_stations where id = p_station;
  if not found then raise exception 'ไม่พบสถานี' using errcode = 'PT404'; end if;
  perform app.assert_branch_settings(st.branch_id);
  if p_output <> 'screen' and v_printer is null then
    raise exception 'ใส่ที่อยู่เครื่องพิมพ์ของ % ก่อน', st.name;
  end if;
  update public.kitchen_stations set output = p_output, printer = v_printer where id = p_station;
end $$;

create or replace function public.set_receipt_printer(p_branch uuid, p_printer jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_branch_settings(p_branch);
  update public.branches set receipt_printer = app.clean_printer(p_printer) where id = p_branch;
end $$;

-- A test page on a station's printer (p_station) or the receipt printer (null).
create or replace function public.print_test_page(p_branch uuid, p_station uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_branch_settings(p_branch);
  v_target jsonb;
  v_name   text;
  v_id     uuid;
begin
  if p_station is null then
    select receipt_printer, 'ใบเสร็จ' into v_target, v_name from public.branches where id = p_branch;
  else
    select printer, name into v_target, v_name from public.kitchen_stations where id = p_station and branch_id = p_branch;
  end if;
  if v_target is null then raise exception 'ยังไม่ได้ใส่ที่อยู่เครื่องพิมพ์' using errcode = 'P0001'; end if;
  if not app.has_print_bridge(p_branch) then
    raise exception 'ยังไม่มีตัวเชื่อมเครื่องพิมพ์ที่สาขานี้' using errcode = 'P0001';
  end if;
  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload)
  values (v_tenant, p_branch, 'test', v_target || jsonb_build_object('name', v_name),
          jsonb_build_object('title', v_name, 'at', now(),
                             'branch', (select name from public.branches where id = p_branch)))
  returning id into v_id;
  return v_id;
end $$;

-- Everything the printer page shows.
create or replace function public.branch_printing(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_branch_settings(p_branch);
  return jsonb_build_object(
    'stations', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name,
                                                              'output', s.output, 'printer', s.printer) order by s.name, s.key)
                            from public.kitchen_stations s where s.branch_id = p_branch), '[]'),
    'receiptPrinter', (select receipt_printer from public.branches where id = p_branch),
    'bridges', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'createdAt', b.created_at,
                                                             'lastSeenAt', b.last_seen_at) order by b.created_at)
                           from public.print_bridges b where b.branch_id = p_branch and b.revoked_at is null), '[]'),
    'jobs', coalesce((select jsonb_agg(j order by j ->> 'createdAt' desc) from (
                        select jsonb_build_object('id', id, 'kind', kind, 'printer', target ->> 'name', 'status', status,
                                                  'attempts', attempts, 'error', error, 'createdAt', created_at,
                                                  'printedAt', printed_at) j
                          from public.print_jobs where branch_id = p_branch order by created_at desc limit 20) x), '[]'));
end $$;

-- -----------------------------------------------------------------------------
-- The bridge (anon + token; called by /api/v1/print-bridge)
-- -----------------------------------------------------------------------------
create or replace function app.bridge_by_token(p_token text) returns public.print_bridges
language plpgsql security definer set search_path = '' as $$
declare
  br public.print_bridges;
begin
  select * into br from public.print_bridges
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and revoked_at is null;
  if not found then
    raise exception 'ตัวเชื่อมนี้ใช้ไม่ได้ (ถูกยกเลิกหรือรหัสผิด)' using errcode = 'PT403';
  end if;
  update public.print_bridges set last_seen_at = now() where id = br.id;
  return br;
end $$;

-- Hand out waiting jobs. A failed job waits 5 s × attempts before its next
-- try (a printer out of paper gets ~2.5 minutes over 8 attempts); one stuck
-- 'printing' for 2 minutes (bridge died mid-job) is handed out again.
create or replace function public.bridge_claim_jobs(p_token text, p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  br  public.print_bridges := app.bridge_by_token(p_token);
  out jsonb;
begin
  with picked as (
    select id from public.print_jobs
     where branch_id = br.branch_id
       and ((status = 'queued' and (claimed_at is null or claimed_at < now() - make_interval(secs => 5 * attempts)))
            or (status = 'printing' and claimed_at < now() - interval '2 minutes'))
       and created_at > now() - interval '1 day'
     order by created_at
     limit least(greatest(coalesce(p_limit, 10), 1), 50)
     for update skip locked
  ), upd as (
    update public.print_jobs j set status = 'printing', attempts = j.attempts + 1, claimed_at = now()
      from picked where j.id = picked.id
    returning j.id, j.kind, j.target, j.payload, j.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'target', target, 'payload', payload)
                            order by created_at), '[]') into out from upd;
  return out;
end $$;

create or replace function public.bridge_finish_job(p_token text, p_job uuid, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  br public.print_bridges := app.bridge_by_token(p_token);
begin
  update public.print_jobs
     set status = case when p_ok then 'done'::public.print_job_status
                       when attempts >= 8 then 'failed'::public.print_job_status
                       else 'queued'::public.print_job_status end,
         error = case when p_ok then null else left(p_error, 300) end,
         printed_at = case when p_ok then now() end
   where id = p_job and branch_id = br.branch_id and status = 'printing';
end $$;

revoke execute on function app.clean_printer, app.has_print_bridge, app.enqueue_kitchen_jobs,
  app.assert_branch_settings, app.bridge_by_token from public, anon, authenticated;
revoke execute on function public.print_document, public.branch_receipt_printer, public.branch_prints_tickets, public.create_print_bridge, public.revoke_print_bridge,
  public.set_station_printer, public.set_receipt_printer, public.print_test_page, public.branch_printing,
  public.bridge_claim_jobs, public.bridge_finish_job from public;
grant execute on function public.print_document, public.branch_receipt_printer, public.branch_prints_tickets, public.create_print_bridge, public.revoke_print_bridge,
  public.set_station_printer, public.set_receipt_printer, public.print_test_page, public.branch_printing to authenticated;
revoke execute on function public.print_document, public.branch_receipt_printer, public.branch_prints_tickets, public.create_print_bridge, public.revoke_print_bridge,
  public.set_station_printer, public.set_receipt_printer, public.print_test_page, public.branch_printing from anon;
grant execute on function public.bridge_claim_jobs, public.bridge_finish_job to anon;

-- Same as before, plus kitchen tickets for printer stations.
create or replace function app.store_order(o public.orders, p_items jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ins boolean;
begin
  insert into public.orders
    (id, tenant_id, branch_id, session_id, channel, pay_timing, status,
     placed_by, customer_ref, device_id, note, client_created_at)
  values
    (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
     coalesce(o.pay_timing, 'after'), 'open',
     o.placed_by, left(o.customer_ref, 64), left(o.device_id, 64), left(o.note, 500),
     least(coalesce(o.client_created_at, now()), now()))
  on conflict (id) do nothing;
  ins := found;

  -- A replayed order keeps the items it was first stored with.
  if ins then
    insert into public.order_items
      (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price,
       buffet_included, station_key, modifiers, note, status)
    select i.id, o.tenant_id, o.branch_id, o.id, i.menu_item_id,
           coalesce(m.name, i.name) || case when mods.label <> '' then ' · ' || mods.label else '' end,
           i.qty,
           -- Add-ons are charged even on buffet-included items.
           case when inc.included then 0
                else coalesce(app.channel_price(o.channel, m.price, m.takeaway_price, m.delivery_price), i.unit_price) end
           + mods.delta,
           inc.included,
           coalesce(m.station_key, i.station_key),
           mods.snapshot,
           left(i.note, 200),
           'pending'
      from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
      left join public.branch_menu m
             on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
      -- Buffet inclusion is decided by the table's package, not by the device.
      cross join lateral (
        select exists (
          select 1 from public.table_sessions s
            join public.buffet_package_items bpi on bpi.package_id = s.buffet_package_id
           where s.id = o.session_id and bpi.menu_item_id = i.menu_item_id
        ) as included
      ) inc
      -- Choices are ids only; names and prices come from the menu.
      cross join lateral app.resolve_modifiers(o.tenant_id, i.menu_item_id, coalesce(m.name, i.name, 'เมนู'), i.modifiers) mods
    on conflict (id) do nothing;
    perform app.enqueue_kitchen_jobs(o.id);
  end if;
  return ins;
end $$;
