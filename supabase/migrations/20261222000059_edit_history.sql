-- Edit history: who cancelled or changed bills, items, payments, prices and
-- staff roles, read from audit_log.
--
-- audit_log.event says what kind of change a row is. It is worked out when the
-- row is written, so the screen can filter and page on an index however many
-- routine rows (new orders, normal payments) the log holds. Null = routine, or
-- a table this list does not know yet.

-- Must never fail: it runs inside every audited write (about 0.01 ms in plpgsql;
-- the same as a SQL function is 15 times slower because it can't be inlined).
create or replace function app.audit_event(p_table text, p_action text, o jsonb, n jsonb) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
begin
  return case p_table
    when 'bills' then case when p_action = 'update' then case
      when n ->> 'status' = 'voided' and o ->> 'status' <> 'voided' then 'bill_voided'
      when o ->> 'status' <> 'open' and (n ->> 'status' = 'open' or n -> 'subtotal' is distinct from o -> 'subtotal'
           or n -> 'discount' is distinct from o -> 'discount' or n -> 'total' is distinct from o -> 'total') then 'bill_changed'
      -- A choice someone made: the preset, reason, promotion, points or the typed
      -- amount. Re-adding a percentage after a new dish is not one.
      when o ->> 'status' = 'open' and n ->> 'status' = 'open' and (
           n -> 'discount_preset_id' is distinct from o -> 'discount_preset_id'
        or n -> 'discount_reason' is distinct from o -> 'discount_reason'
        or n -> 'promotion_id' is distinct from o -> 'promotion_id'
        or n -> 'points_redeemed' is distinct from o -> 'points_redeemed'
        or (n ->> 'discount_preset_id' is null and n -> 'subtotal' = o -> 'subtotal'
            and (n ->> 'discount')::numeric - (n ->> 'points_discount')::numeric - (n ->> 'promotion_discount')::numeric
             <> (o ->> 'discount')::numeric - (o ->> 'points_discount')::numeric - (o ->> 'promotion_discount')::numeric)) then 'discount'
      end end
    when 'order_items' then case
      when p_action = 'update' and n ->> 'status' = 'voided' and o ->> 'status' <> 'voided' then 'item_voided'
      when p_action = 'delete' then 'item_changed'
      when p_action = 'update' and (n -> 'qty' is distinct from o -> 'qty' or n -> 'unit_price' is distinct from o -> 'unit_price') then 'item_changed'
      end
    when 'payments' then case
      when p_action = 'delete' then 'payment_changed'
      when p_action = 'update' and (n -> 'amount' is distinct from o -> 'amount' or n -> 'method' is distinct from o -> 'method'
           or (n -> 'status' is distinct from o -> 'status' and not (o ->> 'status' = 'pending' and n ->> 'status' = 'confirmed'))) then 'payment_changed'
      end
    when 'cash_drawer_sessions' then case
      when p_action = 'update' and n -> 'difference' is distinct from o -> 'difference'
           and jsonb_typeof(n -> 'difference') = 'number' and n -> 'difference' <> '0'::jsonb then 'drawer_difference'
      end
    when 'cash_movements' then case when coalesce(n, o) ->> 'kind' = 'pay_out' then 'cash_out' end
    when 'tax_invoices' then case when p_action in ('insert', 'update', 'delete') then 'tax_invoice' end
    when 'credit_notes' then case when p_action in ('insert', 'update', 'delete') then 'credit_note' end
    when 'menu_items' then case
      when p_action = 'update' and (n -> 'price' is distinct from o -> 'price' or n -> 'takeaway_price' is distinct from o -> 'takeaway_price'
           or n -> 'delivery_price' is distinct from o -> 'delivery_price') then 'menu_price'
      end
    when 'menu_item_branch_overrides' then case
      when p_action in ('insert', 'update', 'delete')
       and (n ->> 'price' is distinct from o ->> 'price' or n ->> 'takeaway_price' is distinct from o ->> 'takeaway_price'
            or n ->> 'delivery_price' is distinct from o ->> 'delivery_price') then 'menu_price'
      end
    when 'buffet_packages' then case
      when p_action = 'update' and (n -> 'price_adult' is distinct from o -> 'price_adult' or n -> 'price_child' is distinct from o -> 'price_child'
           or n -> 'weekend_price_adult' is distinct from o -> 'weekend_price_adult'
           or n -> 'weekend_price_child' is distinct from o -> 'weekend_price_child') then 'menu_price'
      end
    when 'buffet_package_branch_prices' then case
      when p_action in ('insert', 'update', 'delete')
       and (n ->> 'price_adult' is distinct from o ->> 'price_adult' or n ->> 'price_child' is distinct from o ->> 'price_child'
            or n ->> 'weekend_price_adult' is distinct from o ->> 'weekend_price_adult'
            or n ->> 'weekend_price_child' is distinct from o ->> 'weekend_price_child') then 'menu_price'
      end
    when 'role_assignments' then case
      when p_action in ('insert', 'delete') then 'staff_role'
      when p_action = 'update' and (n -> 'role_key' is distinct from o -> 'role_key' or n -> 'branch_id' is distinct from o -> 'branch_id'
           or n -> 'ends_at' is distinct from o -> 'ends_at' or n -> 'starts_at' is distinct from o -> 'starts_at') then 'staff_role'
      end
  end;
end $$;
revoke execute on function app.audit_event(text, text, jsonb, jsonb) from public, anon, authenticated;

alter table public.audit_log
  add column event text generated always as (app.audit_event(table_name, action, old_data, new_data)) stored;
comment on column public.audit_log.event is 'Kind of change shown in the edit history; null = routine. See app.audit_event.';
create index audit_log_event_idx on public.audit_log (tenant_id, at desc, id desc) include (event, actor_user_id) where event is not null;

-- The brand's buffet prices were the one price list without an audit trail.
-- A new package is written as insert + update in one transaction: not a change.
create trigger audit after update on public.buffet_packages
  for each row when (old.created_at < now() and (old.price_adult, old.price_child, old.weekend_price_adult, old.weekend_price_child)
                     is distinct from (new.price_adult, new.price_child, new.weekend_price_adult, new.weekend_price_child))
  execute function app.audit();

-- -----------------------------------------------------------------------------
-- What the screen may show
-- -----------------------------------------------------------------------------
-- Allowlist. Anything not named here never leaves the database: customers, tax
-- invoice buyers, payment references, notes to the kitchen, ids and secrets.
create or replace function app.audit_fields(p_table text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_table
    when 'bills' then array['status', 'subtotal', 'discount', 'discount_reason', 'promotion_discount', 'points_redeemed', 'points_discount',
                            'service_charge', 'vat', 'total', 'void_reason', 'refund_method']
    when 'order_items' then array['name', 'qty', 'unit_price', 'status', 'void_reason']
    when 'payments' then array['method', 'amount', 'status']
    when 'cash_drawer_sessions' then array['opening_float', 'expected_cash', 'counted_cash', 'difference', 'note']
    when 'cash_movements' then array['kind', 'amount', 'reason']
    when 'tax_invoices' then array['number', 'subtotal', 'discount', 'service_charge', 'vat', 'total']
    when 'credit_notes' then array['number', 'invoice_number', 'original_value', 'difference', 'vat', 'total', 'refund_method', 'reason']
    when 'menu_items' then array['name', 'price', 'takeaway_price', 'delivery_price']
    when 'menu_item_branch_overrides' then array['price', 'takeaway_price', 'delivery_price']
    when 'buffet_packages' then array['name', 'price_adult', 'price_child', 'weekend_price_adult', 'weekend_price_child']
    when 'buffet_package_branch_prices' then array['price_adult', 'price_child', 'weekend_price_adult', 'weekend_price_child']
    when 'role_assignments' then array['role_key', 'kind', 'starts_at', 'ends_at']
    else '{}'::text[]
  end
$$;
revoke execute on function app.audit_fields(text) from public, anon, authenticated;

-- One side of a change: allowed fields that differ from the other side.
create or replace function app.audit_shown(p_table text, p_side jsonb, p_other jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, case when k = 'role_key'
                    then to_jsonb(coalesce((select r.name from public.roles r where r.key = p_side ->> k), p_side ->> k))
                    else p_side -> k end), '{}')
    from unnest(app.audit_fields(p_table)) k
   where p_side ? k and p_side -> k is distinct from coalesce(p_other -> k, 'null'::jsonb)
$$;
revoke execute on function app.audit_shown(text, jsonb, jsonb) from public, anon, authenticated;

create or replace function app.check_edit_history(p_tenant uuid, p_from date, p_to date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('audit.read')) then
    raise exception 'ไม่มีสิทธิ์ดูประวัติการแก้ไขของร้านนี้' using errcode = 'PT403';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 1 ปี' using errcode = 'P0001';
  end if;
end $$;
revoke execute on function app.check_edit_history(uuid, date, date) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- One page of history, newest first. Days are Bangkok days.
-- p_events null = every kind. p_before = `next` of the page before.
-- -----------------------------------------------------------------------------
create or replace function public.edit_history(
  p_tenant uuid, p_from date, p_to date, p_branch uuid default null, p_person uuid default null,
  p_events text[] default null, p_before bigint default null, p_size int default 30
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size int := least(greatest(coalesce(p_size, 30), 1), 100);
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Bangkok';
  v_to   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Bangkok';
  v_at   timestamptz := 'infinity';
  r      jsonb;
begin
  perform app.check_edit_history(p_tenant, p_from, p_to);
  if p_before is not null then
    select a.at into v_at from public.audit_log a where a.id = p_before and a.tenant_id = p_tenant;
    if not found then raise exception 'ไม่พบรายการก่อนหน้า โหลดหน้านี้ใหม่' using errcode = 'PT404'; end if;
  end if;

  with hit as materialized (
    select a.* from public.audit_log a
     where a.tenant_id = p_tenant and a.event is not null and a.at >= v_from and a.at < v_to
       and (a.at, a.id) < (v_at, coalesce(p_before, 9223372036854775807))
       and (p_events is null or a.event = any (p_events))
       and (p_person is null or a.actor_user_id = p_person)
       and (p_branch is null or coalesce(a.new_data, a.old_data) ->> 'branch_id' = p_branch::text)
       -- Splitting or merging bills shares a discount out; nobody gave a new one.
       -- (Rows of one transaction have the same `at`.)
       and not (a.event = 'discount' and exists (
             select 1 from public.audit_log s
              where s.tenant_id = a.tenant_id and s.at = a.at and s.table_name = 'bills' and s.row_id <> a.row_id
                and (s.action = 'delete' or s.event = 'discount')))
     order by a.at desc, a.id desc limit v_size + 1),
  page as (select * from hit order by at desc, id desc limit v_size),
  -- Setting a discount writes the bill twice (the choice, then the new totals):
  -- show the bill before the first write and after the last.
  side as (
    select p.id, p.at, p.event, p.action, p.table_name, p.row_id, p.actor_user_id, p.via_grant_id,
           case when p.event = 'discount' then (select f.old_data from public.audit_log f
             where f.tenant_id = p.tenant_id and f.table_name = 'bills' and f.row_id = p.row_id and f.at = p.at order by f.id limit 1)
             else p.old_data end as o,
           case when p.event = 'discount' then (select f.new_data from public.audit_log f
             where f.tenant_id = p.tenant_id and f.table_name = 'bills' and f.row_id = p.row_id and f.at = p.at order by f.id desc limit 1)
             else p.new_data end as n
      from page p),
  ref as (
    select s.*, coalesce(s.n, s.o) as d,
           case s.table_name
             when 'bills' then s.row_id::uuid
             when 'order_items' then (select l.bill_id from public.bill_lines l where l.order_item_id = s.row_id::uuid and l.tenant_id = p_tenant limit 1)
             when 'payments' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
             when 'tax_invoices' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
             when 'credit_notes' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
           end as bill_id
      from side s)
  select jsonb_build_object(
    'next', case when (select count(*) from hit) > v_size then (select id from page order by at, id limit 1) end,
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'at', x.at, 'event', x.event, 'action', x.action, 'table', x.table_name,
      'actorId', x.actor_user_id,
      'actorName', case when x.actor_user_id is not null then coalesce(nullif(trim(actor.display_name), ''), 'ไม่ทราบชื่อ') end,
      'setupTeam', x.via_grant_id is not null,
      'branchName', br.name,
      'billId', x.bill_id,
      'tableLabel', ts.label,
      'subject', case x.table_name
        when 'order_items' then x.d ->> 'name'
        when 'menu_items' then x.d ->> 'name'
        when 'buffet_packages' then x.d ->> 'name'
        when 'menu_item_branch_overrides' then (select m.name from public.menu_items m where m.id = (x.d ->> 'menu_item_id')::uuid and m.tenant_id = p_tenant)
        when 'buffet_package_branch_prices' then (select b.name from public.buffet_packages b where b.id = (x.d ->> 'package_id')::uuid and b.tenant_id = p_tenant)
        when 'role_assignments' then (select coalesce(nullif(trim(pr.display_name), ''), 'ไม่ทราบชื่อ') from public.profiles pr where pr.user_id = (x.d ->> 'user_id')::uuid)
        when 'tax_invoices' then x.d ->> 'number'
        when 'credit_notes' then x.d ->> 'number'
        when 'bills' then case when x.o -> 'promotion_id' is distinct from x.n -> 'promotion_id'
          then (select pm.name from public.promotions pm where pm.id = coalesce(x.n ->> 'promotion_id', x.o ->> 'promotion_id')::uuid and pm.tenant_id = p_tenant) end
        end,
      'qty', case when x.table_name = 'order_items' then x.d -> 'qty' end,
      'roleName', case when x.table_name = 'role_assignments' then (select rl.name from public.roles rl where rl.key = x.d ->> 'role_key') end,
      'amount', case x.event
        when 'bill_voided' then x.d -> 'total'
        when 'bill_changed' then x.d -> 'total'
        when 'item_voided' then to_jsonb((x.d ->> 'qty')::numeric * (x.d ->> 'unit_price')::numeric)
        when 'discount' then case when (x.n ->> 'discount')::numeric > 0 then x.n -> 'discount' else x.o -> 'discount' end
        when 'payment_changed' then x.d -> 'amount'
        when 'drawer_difference' then x.d -> 'difference'
        when 'cash_out' then x.d -> 'amount'
        when 'tax_invoice' then x.d -> 'total'
        when 'credit_note' then coalesce(x.d -> 'total', x.d -> 'amount')
        end,
      'reason', nullif(trim(left(case x.table_name
        when 'bills' then case when x.event = 'bill_voided' then x.n ->> 'void_reason' else coalesce(x.n ->> 'discount_reason', x.o ->> 'discount_reason') end
        when 'order_items' then x.d ->> 'void_reason'
        when 'cash_movements' then x.d ->> 'reason'
        when 'cash_drawer_sessions' then x.d ->> 'note'
        when 'credit_notes' then x.d ->> 'reason'
        end, 500)), ''),
      'before', app.audit_shown(x.table_name, x.o, x.n),
      'after', app.audit_shown(x.table_name, x.n, x.o)
    ) order by x.at desc, x.id desc), '[]'))
    into r
    from ref x
    left join public.profiles actor on actor.user_id = x.actor_user_id
    left join public.branches br on br.id = (x.d ->> 'branch_id')::uuid and br.tenant_id = p_tenant
    left join public.bills bl on bl.id = x.bill_id and bl.tenant_id = p_tenant
    left join public.orders od on x.table_name = 'order_items' and od.id = (x.d ->> 'order_id')::uuid and od.tenant_id = p_tenant
    left join public.table_sessions ts on ts.id = coalesce(bl.session_id, od.session_id) and ts.tenant_id = p_tenant;
  return r;
end $$;

-- Cancelled bills and items in the range, in total and per person, and who can
-- be picked in the person filter.
create or replace function public.edit_history_summary(
  p_tenant uuid, p_from date, p_to date, p_branch uuid default null, p_person uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Bangkok';
  v_to   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Bangkok';
  r      jsonb;
begin
  perform app.check_edit_history(p_tenant, p_from, p_to);
  with v as materialized (
    select a.actor_user_id as uid, a.event,
           case a.event when 'bill_voided' then (a.new_data ->> 'total')::numeric
                        else (a.new_data ->> 'qty')::numeric * (a.new_data ->> 'unit_price')::numeric end as amount
      from public.audit_log a
     where a.tenant_id = p_tenant and a.event is not null and a.event in ('bill_voided', 'item_voided') and a.at >= v_from and a.at < v_to
       and (p_branch is null or a.new_data ->> 'branch_id' = p_branch::text)
       and (p_person is null or a.actor_user_id = p_person)),
  per as (
    select uid, count(*) filter (where event = 'bill_voided') as bills, count(*) filter (where event = 'item_voided') as items,
           sum(amount) as amount
      from v group by uid),
  people as (
    select ra.user_id as uid from public.role_assignments ra where ra.tenant_id = p_tenant
    union
    select a.actor_user_id from public.audit_log a
     where a.tenant_id = p_tenant and a.event is not null and a.at >= v_from and a.at < v_to and a.actor_user_id is not null)
  select jsonb_build_object(
    'voidedBills', (select count(*) from v where event = 'bill_voided'),
    'voidedItems', (select count(*) from v where event = 'item_voided'),
    'voidedAmount', (select coalesce(sum(amount), 0) from v),
    'perPerson', coalesce((
      select jsonb_agg(jsonb_build_object('userId', per.uid,
               'name', case when per.uid is not null then coalesce(nullif(trim(pr.display_name), ''), 'ไม่ทราบชื่อ') end,
               'voidedBills', per.bills, 'voidedItems', per.items, 'voidedAmount', per.amount) order by per.amount desc, per.uid)
        from per left join public.profiles pr on pr.user_id = per.uid), '[]'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', people.uid, 'name', coalesce(nullif(trim(pr.display_name), ''), 'ไม่ทราบชื่อ')) order by pr.display_name, people.uid)
        from people left join public.profiles pr on pr.user_id = people.uid), '[]'))
    into r;
  return r;
end $$;

revoke execute on function public.edit_history(uuid, date, date, uuid, uuid, text[], bigint, int),
                           public.edit_history_summary(uuid, date, date, uuid, uuid) from public, anon;
grant execute on function public.edit_history(uuid, date, date, uuid, uuid, text[], bigint, int),
                          public.edit_history_summary(uuid, date, date, uuid, uuid) to authenticated;
