-- =============================================================================
-- Review fixes (December 2026 database review).
--
--  1. Orders: the device no longer prices anything. store_order used the
--     device's unit_price whenever an item was not on the branch menu (e.g. a
--     null menu_item_id), so anyone with order.write could ring up a steak at
--     0.01 baht through sync_orders. Every item must now be on the branch menu;
--     name, price and station always come from the menu.
--  2. Orders: clients lose the table-level UPDATE they still had (status,
--     session_id, placed_by ... were writable by order.write). Orders are only
--     written through SECURITY DEFINER functions, like bills and payments.
--  3. Members: customers had a table-level UPDATE next to the intended
--     (display_name, phone) column grant, so member.manage could set points
--     without a ledger row or forge consent timestamps. Only the two columns
--     stay writable; points go through adjust_points, consent through sign-up.
--  4. Branch billing settings written straight to branches.settings (allowed
--     for branch.settings) skipped set_branch_billing's checks: a negative VAT
--     or service-charge rate gave silent discounts. A trigger now applies the
--     same limits to every write of settings.billing.
--  5. Split/merge with a preset discount: the first part kept the preset, so a
--     fixed-amount preset was taken in full again on that part (100 baht off a
--     bill split in two became 150). Split and merge now keep the discount as
--     the amount it was (preset cleared, reason kept), so parts add up exactly.
--  6. PDPA: imported members' names and phones stayed in migration.stg_members
--     forever. erase_member now removes the member's staging rows, and
--     finish_run clears a finished run's staging tables.
--  7. Indexes for hot paths: role assignments by user (behind every RLS check,
--     including loans the partial index can't serve), confirmed payments by
--     confirmation time (day close, cash drawer), audit rows of one record
--     (member erasure redaction).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Prices come from the menu, never from the device
-- -----------------------------------------------------------------------------
create or replace function app.store_order(o public.orders, p_items jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ins boolean;
  v_bad text;
begin
  -- Every item must be on this branch's menu: its price is the only one used.
  select coalesce(nullif(trim(i.name), ''), 'รายการ') into v_bad
    from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
    left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
   where m.menu_item_id is null
   limit 1;
  if found then
    raise exception '% ไม่มีในเมนูของสาขานี้ กรุณาโหลดเมนูใหม่', v_bad using errcode = 'P0001';
  end if;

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
           m.name || case when mods.label <> '' then ' · ' || mods.label else '' end,
           i.qty,
           -- Add-ons are charged even on buffet-included items.
           case when inc.included then 0
                else app.channel_price(o.channel, m.price, m.takeaway_price, m.delivery_price) end
           + mods.delta,
           inc.included,
           m.station_key,
           mods.snapshot,
           left(i.note, 200),
           'pending'
      from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
      join public.branch_menu m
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
      cross join lateral app.resolve_modifiers(o.tenant_id, i.menu_item_id, m.name, i.modifiers) mods
    on conflict (id) do nothing;
    perform app.enqueue_kitchen_jobs(o.id);
  end if;
  return ins;
end $$;
revoke execute on function app.store_order from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. No direct writes on orders
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.orders from authenticated, anon;
drop policy if exists "update orders" on public.orders;
drop policy if exists "place orders" on public.orders;

-- -----------------------------------------------------------------------------
-- 3. Members: only name and phone are edited directly
-- -----------------------------------------------------------------------------
revoke update on public.customers from authenticated;
grant update (display_name, phone) on public.customers to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Billing settings keep set_branch_billing's limits on every write
-- -----------------------------------------------------------------------------
create or replace function app.check_branch_billing() returns trigger
language plpgsql set search_path = '' as $$
declare
  v jsonb := new.settings -> 'billing';
begin
  if tg_op = 'UPDATE' and v is not distinct from (old.settings -> 'billing') then
    return new;
  end if;
  if v is null or jsonb_typeof(v) = 'null' then
    return new;  -- the defaults apply (app.bill_policy)
  end if;
  if jsonb_typeof(v) <> 'object' then
    raise exception 'ข้อมูลภาษีและค่าบริการไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v ? 'vatMode' and coalesce(v ->> 'vatMode', '') not in ('none', 'inclusive', 'exclusive') then
    raise exception 'รูปแบบ VAT ไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v ? 'vatRate' and (jsonb_typeof(v -> 'vatRate') <> 'number'
                        or (v ->> 'vatRate')::numeric not between 0 and 0.10) then
    raise exception 'อัตรา VAT ต้องอยู่ระหว่าง 0-10%%' using errcode = 'P0001';
  end if;
  if v ? 'serviceChargeRate' and (jsonb_typeof(v -> 'serviceChargeRate') <> 'number'
                                  or (v ->> 'serviceChargeRate')::numeric not between 0 and 0.20) then
    raise exception 'ค่าบริการต้องอยู่ระหว่าง 0-20%%' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function app.check_branch_billing() from public, anon, authenticated;

drop trigger if exists branches_check_billing on public.branches;
create trigger branches_check_billing
  before insert or update of settings on public.branches
  for each row execute function app.check_branch_billing();

-- -----------------------------------------------------------------------------
-- 5. Split and merge keep the discount amount, not the preset
-- -----------------------------------------------------------------------------
create or replace function public.split_bill_evenly(p_bill uuid, p_parts integer) returns uuid[]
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
  -- The discount is shared the same way, as a fixed amount: a preset left on
  -- one part would be worked out again on that part alone.
  for k in 1..p_parts loop
    update public.bills
       set discount = ((disc / p_parts) + case when k - 1 < disc - (disc / p_parts) * p_parts then 1 else 0 end) / 100.0,
           discount_preset_id = null,
           discount_reason = b.discount_reason
     where id = ids[k];
    perform app.recalc_bill(ids[k]);
  end loop;
  return ids;
end $$;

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
  -- Both bills' discounts, as amounts (a preset would be worked out again on
  -- the merged subtotal and drop the other bill's discount).
  update public.bills
     set discount = t.discount + s.discount,
         discount_preset_id = null,
         discount_reason = coalesce(t.discount_reason, s.discount_reason)
   where id = t.id;
  delete from public.bills where id = s.id;
  perform app.recalc_bill(t.id);
end $$;

revoke execute on function public.split_bill_evenly(uuid, integer), public.merge_bills(uuid, uuid) from public, anon;
grant execute on function public.split_bill_evenly(uuid, integer), public.merge_bills(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. PDPA: no personal data left behind in import staging
-- -----------------------------------------------------------------------------
create or replace function public.erase_member(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers;
  v_bills  int;
  v_ledger int;
begin
  c := app.member_for_request(p_customer);
  perform 1 from public.customers where id = c.id for update;
  if exists (select 1 from public.bills where customer_id = c.id and status = 'open') then
    raise exception 'สมาชิกนี้อยู่ในบิลที่ยังไม่ปิด ปิดบิลหรือเอาสมาชิกออกจากบิลก่อน' using errcode = 'P0001';
  end if;
  update public.bills set customer_id = null where customer_id = c.id and tenant_id = c.tenant_id;
  get diagnostics v_bills = row_count;
  select count(*) into v_ledger from public.points_ledger where customer_id = c.id;
  delete from migration.source_refs where tenant_id = c.tenant_id and entity = 'member' and target_id = c.id;
  -- The imported file's copy of the person (name, phone) goes too.
  delete from migration.stg_members x
   using migration.runs r
   where r.id = x.run_id and r.tenant_id = c.tenant_id
     and (x.target_id = c.id or (c.phone is not null and x.phone = c.phone));
  delete from public.customers where id = c.id;
  update public.audit_log
     set old_data = case when old_data is not null then jsonb_build_object('id', c.id, 'redacted', true) end,
         new_data = case when new_data is not null then jsonb_build_object('id', c.id, 'redacted', true) end
   where table_name = 'customers' and row_id = c.id::text and tenant_id = c.tenant_id;
  perform app.log_member_request(c, 'member_erase',
    jsonb_build_object('billsUnlinked', v_bills, 'ledgerRowsRemoved', v_ledger));
  return jsonb_build_object('billsUnlinked', v_bills, 'ledgerRowsRemoved', v_ledger);
end $$;
revoke execute on function public.erase_member(uuid) from public, anon;
grant execute on function public.erase_member(uuid) to authenticated;

-- A finished run is never applied again: its staged copy of the files goes.
create or replace function migration.finish_run(p_run uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update migration.runs set status = 'done', updated_at = now() where id = p_run and status = 'open';
  if not found then
    return;
  end if;
  delete from migration.stg_categories where run_id = p_run;
  delete from migration.stg_modifier_groups where run_id = p_run;
  delete from migration.stg_modifier_options where run_id = p_run;
  delete from migration.stg_items where run_id = p_run;
  delete from migration.stg_item_prices where run_id = p_run;
  delete from migration.stg_item_modifiers where run_id = p_run;
  delete from migration.stg_tables where run_id = p_run;
  delete from migration.stg_members where run_id = p_run;
  delete from migration.stg_sales where run_id = p_run;
  delete from migration.stg_sale_lines where run_id = p_run;
end $$;
revoke all on function migration.finish_run(uuid) from public;
grant execute on function migration.finish_run(uuid) to migrator;

-- -----------------------------------------------------------------------------
-- 7. Indexes
-- -----------------------------------------------------------------------------
create index if not exists role_assignments_user_idx on public.role_assignments (user_id);
create index if not exists payments_confirmed_at_idx on public.payments (branch_id, confirmed_at)
  include (method, amount) where status = 'confirmed';
create index if not exists audit_log_row_idx on public.audit_log (tenant_id, table_name, row_id);
