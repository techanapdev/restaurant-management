-- =============================================================================
-- Checkout: bills from a party's orders, split / move / merge bills,
-- discounts, payments and confirmation, auto-close of the table when paid.
--
--  * Bills, bill lines and payments are written only through the functions
--    below; clients keep read access via RLS. Totals are always recomputed
--    here from the lines and the branch's billing policy, so a client can't
--    store a total that doesn't match its lines.
--  * Money rules mirror packages/restaurant/src/billing.ts (computeBill):
--    service charge on the discounted subtotal, VAT on net + service charge,
--    extracted for inclusive VAT, added for exclusive. Rounding: half away
--    from zero to the satang (numeric round(x, 2)). pgTAP checks parity.
-- =============================================================================

revoke insert, update, delete on public.bills, public.bill_lines, public.payments from authenticated;

alter table public.bill_lines
  add column kind text not null default 'item' check (kind in ('item', 'buffet', 'overtime'));
alter table public.bills
  add column discount_reason text;

-- -----------------------------------------------------------------------------
-- Pure money helpers
-- -----------------------------------------------------------------------------

-- Branch billing policy with the same defaults as the web app's BillingSettings.
create or replace function app.bill_policy(p_branch uuid)
returns table (vat_mode text, vat_rate numeric, service_rate numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(b.settings -> 'billing' ->> 'vatMode', 'inclusive'),
         coalesce((b.settings -> 'billing' ->> 'vatRate')::numeric, 0.07),
         coalesce((b.settings -> 'billing' ->> 'serviceChargeRate')::numeric, 0)
    from public.branches b where b.id = p_branch
$$;

-- Totals for a subtotal and discount under a policy (baht, 2 decimals).
create or replace function app.compute_totals(
  p_subtotal numeric, p_discount numeric, p_vat_mode text, p_vat_rate numeric, p_service_rate numeric
) returns table (subtotal numeric, discount numeric, service_charge numeric, vat numeric, total numeric)
language plpgsql immutable set search_path = '' as $$
declare
  net numeric := p_subtotal - p_discount;
  sc  numeric := round(net * p_service_rate, 2);
  pre numeric := net + sc;
begin
  subtotal := p_subtotal;
  discount := p_discount;
  service_charge := sc;
  if p_vat_mode = 'none' then
    vat := 0; total := pre;
  elsif p_vat_mode = 'exclusive' then
    vat := round(pre * p_vat_rate, 2); total := pre + vat;
  else
    vat := round(pre * p_vat_rate / (1 + p_vat_rate), 2); total := pre;
  end if;
  return next;
end $$;

-- -----------------------------------------------------------------------------
-- Internal bill helpers (definer; not callable by clients)
-- -----------------------------------------------------------------------------

create or replace function app.recalc_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
  p record;
  sub numeric;
  t record;
begin
  select * into b from public.bills where id = p_bill;
  select * into p from app.bill_policy(b.branch_id);
  select coalesce(sum(amount), 0) into sub from public.bill_lines where bill_id = p_bill;
  select * into t from app.compute_totals(sub, least(b.discount, sub), p.vat_mode, p.vat_rate, p.service_rate);
  update public.bills
     set subtotal = t.subtotal, discount = t.discount, service_charge = t.service_charge, vat = t.vat, total = t.total
   where id = p_bill;
end $$;

-- Order items of a session with the quantity not yet on any (non-void) bill.
create or replace function app.unbilled_items(p_session uuid)
returns table (order_item_id uuid, name text, note text, unit_price numeric, remaining numeric)
language sql stable security definer set search_path = '' as $$
  select i.id, i.name, i.note, i.unit_price,
         i.qty - coalesce((select sum(l.qty) from public.bill_lines l
                             join public.bills bb on bb.id = l.bill_id
                            where l.order_item_id = i.id and bb.status <> 'voided'), 0)
    from public.orders o
    join public.order_items i on i.order_id = o.id
   where o.session_id = p_session and i.status <> 'voided' and not i.buffet_included
$$;

-- Lock a bill for a change: caller needs `p_perm` at its branch; it must be open.
-- With p_unpaid, it must also have no payments (pending or confirmed).
create or replace function app.bill_for_update(p_bill uuid, p_perm text, p_unpaid boolean) returns public.bills
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill for update;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.read') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.branch_id, p_perm) then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้' using errcode = '42501';
  end if;
  if b.status <> 'open' then
    raise exception 'บิลนี้ปิดไปแล้ว' using errcode = 'P0001';
  end if;
  if p_unpaid and exists (select 1 from public.payments where bill_id = b.id and status <> 'rejected') then
    raise exception 'บิลนี้มีการชำระเงินแล้ว แก้ไขไม่ได้' using errcode = 'P0001';
  end if;
  return b;
end $$;

-- Mark a bill paid once confirmed payments cover it; close the table when
-- every bill is paid and nothing is left unbilled.
create or replace function app.settle_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill;
  if b.status <> 'open' then return; end if;
  if (select coalesce(sum(amount), 0) from public.payments where bill_id = b.id and status = 'confirmed') < b.total then
    return;
  end if;
  update public.bills set status = 'paid', closed_by = auth.uid(), closed_at = now() where id = b.id;

  if b.session_id is not null
     and not exists (select 1 from public.bills where session_id = b.session_id and status = 'open')
     and not exists (select 1 from app.unbilled_items(b.session_id) where remaining > 0) then
    update public.table_sessions set status = 'closed', closed_at = now()
     where id = b.session_id and status <> 'closed';
  end if;
end $$;

revoke execute on function app.bill_policy, app.recalc_bill, app.unbilled_items, app.bill_for_update,
  app.settle_bill from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Bill a party
-- -----------------------------------------------------------------------------

-- Put everything not yet billed (items, buffet per head, overtime) on the
-- party's first unpaid bill, creating it if needed. Safe to call again after
-- more orders arrive. Stops QR ordering (session status 'billing').
create or replace function public.prepare_session_bill(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s     public.table_sessions := app.session_for_update(p_session, 'bill.settle');
  v_bill uuid;
  pkg   public.buffet_packages;
  fee   numeric;
  grace int;
  over_ms numeric;
  blocks int;
begin
  -- Voided items leave the unpaid bills they were on.
  delete from public.bill_lines l
   using public.bills b, public.order_items i
   where l.bill_id = b.id and b.session_id = s.id and b.status = 'open'
     and l.order_item_id = i.id and i.status = 'voided'
     and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected');

  select b.id into v_bill from public.bills b
   where b.session_id = s.id and b.status = 'open'
     and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected')
   order by b.opened_at, b.id limit 1;
  if v_bill is null then
    v_bill := gen_random_uuid();
    insert into public.bills (id, tenant_id, branch_id, session_id, opened_by)
    values (v_bill, s.tenant_id, s.branch_id, s.id, auth.uid());
  end if;

  insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount, kind)
  select s.tenant_id, v_bill, u.order_item_id,
         u.name || coalesce(' (' || nullif(u.note, '') || ')', ''),
         u.remaining, u.unit_price, round(u.remaining * u.unit_price, 2), 'item'
    from app.unbilled_items(s.id) u
   where u.remaining > 0;

  if s.buffet_package_id is not null then
    select * into pkg from public.buffet_packages where id = s.buffet_package_id;

    -- Per-head charges once per party.
    if not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                    where b.session_id = s.id and b.status <> 'voided' and l.kind = 'buffet') then
      insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
      select s.tenant_id, v_bill, d, q, p, round(q * p, 2), 'buffet'
        from (values (pkg.name || ' (ผู้ใหญ่)', s.guests_adult::numeric, pkg.price_adult),
                     (pkg.name || ' (เด็ก)', s.guests_child::numeric, coalesce(pkg.price_child, pkg.price_adult))) v(d, q, p)
       where q > 0;
    end if;

    -- Overtime is re-measured each time until it is paid.
    delete from public.bill_lines l using public.bills b
     where l.bill_id = b.id and b.session_id = s.id and b.status = 'open' and l.kind = 'overtime'
       and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected');
    fee := (pkg.rules ->> 'overtime_fee_per_15min')::numeric;
    grace := coalesce((pkg.rules ->> 'grace_minutes')::int, 0);
    if s.due_at is not null and fee > 0
       and not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                        where b.session_id = s.id and b.status <> 'voided' and l.kind = 'overtime') then
      over_ms := extract(epoch from (now() - s.due_at)) * 1000 - grace * 60000;
      if over_ms > 0 then
        blocks := ceil(over_ms / (15 * 60000));
        insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
        values (s.tenant_id, v_bill, 'เกินเวลา ' || blocks * 15 || ' นาที', s.guests_adult + s.guests_child,
                fee * blocks, round((s.guests_adult + s.guests_child) * fee * blocks, 2), 'overtime');
      end if;
    end if;
  end if;

  update public.table_sessions set status = 'billing' where id = s.id;
  perform app.recalc_bill(v_bill);
  return v_bill;
end $$;

-- Back to ordering: unpaid bills are dropped (they are rebuilt on the next
-- checkout). Bills with payments stay.
create or replace function public.reopen_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'bill.settle');
begin
  delete from public.bills b
   where b.session_id = s.id and b.status = 'open'
     and not exists (select 1 from public.payments p where p.bill_id = b.id);
  update public.table_sessions set status = 'open' where id = s.id;
end $$;

-- -----------------------------------------------------------------------------
-- Split / move / merge
-- -----------------------------------------------------------------------------

-- Split one unpaid bill into p_parts equal bills. Every line is shared
-- (qty / n); its amount is divided to the satang, leftovers rotating across
-- bills so no bill is always the one paying extra.
create or replace function public.split_bill_evenly(p_bill uuid, p_parts int) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  b     public.bills := app.bill_for_update(p_bill, 'bill.settle', true);
  ids   uuid[] := array[p_bill];
  l     record;
  k     int;
  cents bigint;
  base  bigint;
  rest  int;
  disc  bigint := round(b.discount * 100);
  part  numeric;
  q     numeric;
  a     numeric;
begin
  if p_parts < 2 or p_parts > 20 then
    raise exception 'แบ่งได้ 2-20 บิล' using errcode = 'P0001';
  end if;
  for k in 2..p_parts loop
    ids := ids || gen_random_uuid();
    insert into public.bills (id, tenant_id, branch_id, session_id, opened_by)
    values (ids[k], b.tenant_id, b.branch_id, b.session_id, auth.uid());
  end loop;

  for l in select bl.*, row_number() over (order by bl.id) - 1 as ord
             from public.bill_lines bl where bl.bill_id = p_bill loop
    -- Quantities: n-1 equal parts to 3 decimals, the last takes the remainder,
    -- so parts always add back to the original exactly.
    part := round(l.qty / p_parts, 3);
    if part * (p_parts - 1) >= l.qty then
      raise exception 'แบ่งรายการ % ต่อไม่ได้', l.description using errcode = 'P0001';
    end if;
    cents := round(l.amount * 100);
    base := cents / p_parts;            -- amounts are positive: integer division truncates
    rest := (cents - base * p_parts)::int;
    for k in 1..p_parts loop
      q := case when k = p_parts then l.qty - part * (p_parts - 1) else part end;
      a := (base + case when ((k - 1 + l.ord) % p_parts) < rest then 1 else 0 end) / 100.0;
      if k = 1 then
        update public.bill_lines set qty = q, amount = a where id = l.id;
      else
        insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount, kind)
        values (l.tenant_id, ids[k], l.order_item_id, l.description, q, l.unit_price, a, l.kind);
      end if;
    end loop;
  end loop;

  -- The discount is shared the same way.
  for k in 1..p_parts loop
    update public.bills
       set discount = ((disc / p_parts) + case when k - 1 < disc - (disc / p_parts) * p_parts then 1 else 0 end) / 100.0,
           discount_reason = b.discount_reason
     where id = ids[k];
    perform app.recalc_bill(ids[k]);
  end loop;
  return ids;
end $$;

-- Move some lines (or part of their quantity) onto a new bill.
-- p_moves: [{"line_id": uuid, "qty": number}]
create or replace function public.move_bill_lines(p_bill uuid, p_moves jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b     public.bills := app.bill_for_update(p_bill, 'bill.settle', true);
  v_new uuid := gen_random_uuid();
  m     record;
  l     public.bill_lines;
  moved numeric;
begin
  if jsonb_typeof(p_moves) <> 'array' or jsonb_array_length(p_moves) = 0 then
    raise exception 'เลือกรายการที่จะแยก' using errcode = 'P0001';
  end if;
  insert into public.bills (id, tenant_id, branch_id, session_id, opened_by)
  values (v_new, b.tenant_id, b.branch_id, b.session_id, auth.uid());

  for m in select (x ->> 'line_id')::uuid as line_id, (x ->> 'qty')::numeric as qty
             from jsonb_array_elements(p_moves) x loop
    select * into l from public.bill_lines where id = m.line_id and bill_id = p_bill for update;
    if not found or m.qty is null or m.qty <= 0 or m.qty > l.qty then
      raise exception 'จำนวนที่แยกไม่ถูกต้อง' using errcode = 'P0001';
    end if;
    if m.qty = l.qty then
      update public.bill_lines set bill_id = v_new where id = l.id;
    else
      moved := round(l.amount * m.qty / l.qty, 2);
      update public.bill_lines set qty = l.qty - m.qty, amount = l.amount - moved where id = l.id;
      insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount, kind)
      values (l.tenant_id, v_new, l.order_item_id, l.description, m.qty, l.unit_price, moved, l.kind);
    end if;
  end loop;

  if not exists (select 1 from public.bill_lines where bill_id = p_bill) then
    raise exception 'ต้องเหลืออย่างน้อยหนึ่งรายการในบิลเดิม' using errcode = 'P0001';
  end if;
  perform app.recalc_bill(p_bill);
  perform app.recalc_bill(v_new);
  return v_new;
end $$;

-- Put a split bill back together (same party, both unpaid).
create or replace function public.merge_bills(p_target uuid, p_source uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.bills;
  s public.bills;
  g record;
begin
  if p_target = p_source then
    raise exception 'เลือกบิลอื่นเพื่อรวม' using errcode = 'P0001';
  end if;
  if p_target < p_source then
    t := app.bill_for_update(p_target, 'bill.settle', true);
    s := app.bill_for_update(p_source, 'bill.settle', true);
  else
    s := app.bill_for_update(p_source, 'bill.settle', true);
    t := app.bill_for_update(p_target, 'bill.settle', true);
  end if;
  if t.session_id is distinct from s.session_id then
    raise exception 'รวมได้เฉพาะบิลของโต๊ะเดียวกัน' using errcode = 'P0001';
  end if;
  update public.bill_lines set bill_id = t.id where bill_id = s.id;
  -- Pieces of the same line (from a split) become one line again.
  for g in select (array_agg(id order by id))[1] as keep, sum(qty) as q, sum(amount) as a,
                  order_item_id, kind, description, unit_price
             from public.bill_lines where bill_id = t.id
            group by order_item_id, kind, description, unit_price having count(*) > 1 loop
    delete from public.bill_lines l
     where l.bill_id = t.id and l.id <> g.keep and l.order_item_id is not distinct from g.order_item_id
       and l.kind = g.kind and l.description = g.description and l.unit_price = g.unit_price;
    update public.bill_lines set qty = g.q, amount = g.a where id = g.keep;
  end loop;
  update public.bills set discount = t.discount + s.discount where id = t.id;
  delete from public.bills where id = s.id;
  perform app.recalc_bill(t.id);
end $$;

-- Discounts reduce takings like voids do, so they need order.void (managers).
create or replace function public.set_bill_discount(p_bill uuid, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := app.bill_for_update(p_bill, 'order.void', true);
begin
  if p_amount is null or p_amount < 0 or p_amount > b.subtotal or p_amount <> round(p_amount, 2) then
    raise exception 'ส่วนลดต้องอยู่ระหว่าง 0 ถึงยอดรวม' using errcode = 'P0001';
  end if;
  if p_amount > 0 and coalesce(trim(p_reason), '') = '' then
    raise exception 'ระบุเหตุผลของส่วนลด' using errcode = 'P0001';
  end if;
  update public.bills
     set discount = p_amount, discount_reason = case when p_amount > 0 then left(trim(p_reason), 200) end
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- -----------------------------------------------------------------------------
-- Payments
-- -----------------------------------------------------------------------------

-- Record a payment (id generated by the device: resending is a no-op).
-- Cash and card are confirmed at once when the caller may confirm payments;
-- PromptPay / transfer wait until someone confirms the money arrived.
create or replace function public.record_payment(
  p_id uuid, p_bill uuid, p_method public.payment_method, p_amount numeric, p_reference text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing  public.payments;
  b         public.bills;
  remaining numeric;
  confirm   boolean;
begin
  select * into existing from public.payments where id = p_id;
  if found then
    if existing.bill_id <> p_bill then
      raise exception 'payment id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('paymentId', existing.id, 'status', existing.status,
                              'billStatus', (select status from public.bills where id = p_bill));
  end if;

  b := app.bill_for_update(p_bill, 'bill.settle', false);
  remaining := b.total - (select coalesce(sum(amount), 0) from public.payments where bill_id = b.id and status <> 'rejected');
  if p_amount is null or p_amount <= 0 or p_amount > remaining or p_amount <> round(p_amount, 2) then
    raise exception 'ยอดชำระต้องไม่เกินยอดค้าง (%)', remaining using errcode = 'P0001';
  end if;

  confirm := p_method in ('cash', 'card') and app.can_at(b.tenant_id, b.branch_id, 'payment.confirm');
  insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, reference,
                               received_by, confirmed_by, confirmed_at)
  values (p_id, b.tenant_id, b.branch_id, b.id, p_method, p_amount,
          case when confirm then 'confirmed' else 'pending' end::public.payment_status,
          left(p_reference, 100), auth.uid(),
          case when confirm then auth.uid() end, case when confirm then now() end);

  perform app.settle_bill(b.id);
  return jsonb_build_object('paymentId', p_id, 'status', case when confirm then 'confirmed' else 'pending' end,
                            'billStatus', (select status from public.bills where id = b.id));
end $$;

-- The cashier saw the transfer arrive (or didn't).
create or replace function public.confirm_payment(p_payment uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or not app.can_at(p.tenant_id, p.branch_id, 'bill.read') then
    raise exception 'ไม่พบรายการชำระเงิน' using errcode = 'PT404';
  end if;
  if not app.can_at(p.tenant_id, p.branch_id, 'payment.confirm') then
    raise exception 'ไม่มีสิทธิ์ยืนยันการชำระเงิน' using errcode = '42501';
  end if;
  if p.status <> 'pending' then
    raise exception 'รายการนี้ยืนยันไปแล้ว' using errcode = 'P0001';
  end if;
  update public.payments
     set status = case when p_accept then 'confirmed' else 'rejected' end::public.payment_status
   where id = p.id; -- trigger stamps confirmed_by / confirmed_at
  perform app.settle_bill(p.bill_id);
  return jsonb_build_object('paymentId', p.id, 'status', case when p_accept then 'confirmed' else 'rejected' end,
                            'billStatus', (select status from public.bills where id = p.bill_id));
end $$;

-- Closing a table no longer goes through a separate step when bills exist,
-- but an empty table (nothing ordered) can still be freed directly.
create or replace function public.close_table_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'bill.settle');
begin
  if exists (select 1 from public.bills where session_id = s.id and status = 'open') then
    raise exception 'ยังมีบิลค้างชำระ' using errcode = 'P0001';
  end if;
  if exists (select 1 from app.unbilled_items(s.id) where remaining > 0) then
    raise exception 'ยังมีรายการที่ยังไม่ได้เช็กบิล' using errcode = 'P0001';
  end if;
  update public.table_sessions set status = 'closed', closed_at = now() where id = s.id;
end $$;

-- -----------------------------------------------------------------------------
-- Read model (invoker: RLS decides what the caller sees)
-- -----------------------------------------------------------------------------
create or replace function public.session_checkout(p_session uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'session', jsonb_build_object(
      'id', s.id, 'label', s.label, 'status', s.status, 'branchId', s.branch_id,
      'guestsAdult', s.guests_adult, 'guestsChild', s.guests_child, 'openedAt', s.opened_at),
    'branch', (select jsonb_build_object(
                 'name', b.name,
                 'promptPayId', b.settings -> 'payment' ->> 'promptPayId',
                 'billing', coalesce(b.settings -> 'billing', '{}'))
                 from public.branches b where b.id = s.branch_id),
    'shopName', (select t.name from public.tenants t where t.id = s.tenant_id),
    'unbilledCount', (select count(*) from public.orders o join public.order_items i on i.order_id = o.id
                       where o.session_id = s.id and i.status <> 'voided' and not i.buffet_included
                         and i.qty > coalesce((select sum(l.qty) from public.bill_lines l join public.bills bb on bb.id = l.bill_id
                                                where l.order_item_id = i.id and bb.status <> 'voided'), 0)),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'status', b.status, 'subtotal', b.subtotal, 'discount', b.discount,
               'discountReason', b.discount_reason, 'serviceCharge', b.service_charge, 'vat', b.vat,
               'total', b.total, 'openedAt', b.opened_at, 'closedAt', b.closed_at,
               'paid', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'confirmed'),
               'pending', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'pending'),
               'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                           'id', l.id, 'description', l.description, 'qty', l.qty, 'unitPrice', l.unit_price,
                           'amount', l.amount, 'kind', l.kind) order by l.kind desc, l.description, l.id), '[]')
                           from public.bill_lines l where l.bill_id = b.id),
               'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', p.id, 'method', p.method, 'amount', p.amount, 'status', p.status,
                              'reference', p.reference, 'createdAt', p.created_at) order by p.created_at), '[]')
                              from public.payments p where p.bill_id = b.id)
             ) order by b.opened_at, b.id)
        from public.bills b where b.session_id = s.id and b.status <> 'voided'
    ), '[]')
  )
    from public.table_sessions s where s.id = p_session
$$;

-- Bills and payments update live on cashier screens.
alter publication supabase_realtime add table public.bills, public.payments;

revoke execute on function public.prepare_session_bill, public.reopen_session, public.split_bill_evenly,
  public.move_bill_lines, public.merge_bills, public.set_bill_discount, public.record_payment,
  public.confirm_payment, public.session_checkout from public, anon;
grant execute on function public.prepare_session_bill, public.reopen_session, public.split_bill_evenly,
  public.move_bill_lines, public.merge_bills, public.set_bill_discount, public.record_payment,
  public.confirm_payment, public.session_checkout to authenticated;
