-- Preset discount buttons and member points (requirement-form item 9).
--
-- Promised scope: bill discounts, preset buttons, and points that members
-- earn and redeem for a discount. No automatic promotions.
--
--  * Presets (brand-wide, promo.manage): "ลด 10%", "ลด 50 บาท", "พนักงาน 20%".
--    A cashier (bill.settle) can apply one; free-form amounts stay with
--    managers (order.void, set_bill_discount). A percent preset follows the
--    bill: it is recomputed whenever the bill's lines change.
--  * Members are the brand's customers (public.customers), found by phone.
--    The brand's program says how many baht earn a point and what a point is
--    worth. Points move only when the bill is paid, in the same transaction:
--    the redeemed points are taken and the earned ones added, so a balance
--    cannot be spent twice and an unpaid bill never costs points.
--  * bills.discount stays the one total the rest of the system uses:
--    preset/manual part + points part.

-- -----------------------------------------------------------------------------
-- Presets
-- -----------------------------------------------------------------------------
create table public.discount_presets (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 40),
  kind       text not null check (kind in ('percent', 'amount')),
  value      numeric(12,2) not null check (value > 0 and (kind <> 'percent' or value <= 100)),
  active     boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);
create index on public.discount_presets (tenant_id, sort);

alter table public.discount_presets enable row level security;
create policy "read presets" on public.discount_presets for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('bill.read')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "manage presets" on public.discount_presets for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
revoke all on public.discount_presets from anon;
create trigger audit after insert or update or delete on public.discount_presets
  for each row execute function app.audit();

-- -----------------------------------------------------------------------------
-- Loyalty program and balances
-- -----------------------------------------------------------------------------
create table public.loyalty_programs (
  tenant_id      uuid primary key references public.tenants (id) on delete cascade,
  enabled        boolean not null default true,
  -- Spend this many baht (bill total) to earn 1 point.
  baht_per_point numeric(12,2) not null default 25 check (baht_per_point > 0),
  -- 1 point takes this many baht off a bill.
  point_value    numeric(12,2) not null default 1 check (point_value > 0),
  -- Smallest redemption.
  min_redeem     int not null default 1 check (min_redeem >= 1),
  updated_at     timestamptz not null default now()
);
alter table public.loyalty_programs enable row level security;
create policy "read program" on public.loyalty_programs for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('member.read')));
create policy "manage program" on public.loyalty_programs for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('member.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('member.manage')));
revoke all on public.loyalty_programs from anon;
create trigger audit after insert or update or delete on public.loyalty_programs
  for each row execute function app.audit();

alter table public.customers add column points int not null default 0 check (points >= 0);
-- One member per phone per brand (phones are stored as Thai local numbers, 0XXXXXXXXX).
create unique index customers_tenant_phone on public.customers (tenant_id, phone) where phone is not null;

create table public.points_ledger (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  customer_id uuid not null,
  bill_id     uuid references public.bills (id) on delete set null,
  delta       int not null check (delta <> 0),
  kind        text not null check (kind in ('earn', 'redeem', 'adjust')),
  note        text check (length(note) <= 200),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.points_ledger (customer_id, created_at desc);
alter table public.points_ledger enable row level security;
create policy "read ledger" on public.points_ledger for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('member.read')));
revoke insert, update, delete on public.points_ledger from authenticated, anon;
revoke all on public.points_ledger from anon;

-- Points columns cannot be written directly (only the functions below).
revoke update (points) on public.customers from authenticated;

alter table public.bills
  add column discount_preset_id uuid references public.discount_presets (id) on delete set null,
  add column customer_id uuid,
  add column points_redeemed int not null default 0 check (points_redeemed >= 0),
  add column points_discount numeric(12,2) not null default 0 check (points_discount >= 0),
  add column points_earned int not null default 0,
  add foreign key (customer_id, tenant_id) references public.customers (id, tenant_id);

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Thai mobile/landline as stored: digits, local form (66XXXXXXXXX → 0XXXXXXXXX).
create or replace function app.thai_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d ~ '^66[1-9][0-9]{7,8}$' then d := '0' || substr(d, 3); end if;
  if d !~ '^0[0-9]{8,9}$' then
    raise exception 'เบอร์โทรไม่ถูกต้อง (เช่น 0812345678)' using errcode = 'P0001';
  end if;
  return d;
end $$;

-- The preset/manual part of a bill's discount for a subtotal.
create or replace function app.preset_amount(p_preset uuid, p_subtotal numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select case kind when 'percent' then round(p_subtotal * value / 100, 2) else least(value, p_subtotal) end
    from public.discount_presets where id = p_preset
$$;

-- Recomputed: a percent preset follows the bill's lines; points stay a fixed
-- amount; the whole discount never exceeds the subtotal.
create or replace function app.recalc_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b    public.bills;
  p    record;
  sub  numeric;
  disc numeric;
  t    record;
begin
  select * into b from public.bills where id = p_bill;
  select * into p from app.bill_policy(b.branch_id);
  select coalesce(sum(amount), 0) into sub from public.bill_lines where bill_id = p_bill;
  disc := case when b.discount_preset_id is not null
               then coalesce(app.preset_amount(b.discount_preset_id, sub), 0) + b.points_discount
               else b.discount end;
  select * into t from app.compute_totals(sub, least(disc, sub), p.vat_mode, p.vat_rate, p.service_rate);
  update public.bills
     set subtotal = t.subtotal, discount = t.discount, service_charge = t.service_charge, vat = t.vat, total = t.total
   where id = p_bill;
end $$;

-- Lock a bill for a change (see 0008). Splitting, moving lines and merging
-- (the only callers asking for bill.settle on an unpaid bill) would spread a
-- points discount over several bills while the points stay on one, so they
-- wait until the points are taken off.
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
  if p_perm = 'bill.settle' and p_unpaid and b.points_redeemed > 0 then
    raise exception 'ยกเลิกการใช้แต้มของบิลนี้ก่อน แล้วค่อยแยกหรือรวมบิล' using errcode = 'P0001';
  end if;
  return b;
end $$;

-- An open, unpaid bill the caller may settle (for discounts and points).
create or replace function app.bill_for_discount(p_bill uuid, p_perm text) returns public.bills
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
begin
  select * into b from public.bills where id = p_bill for update;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.read') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.branch_id, p_perm) then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้' using errcode = 'PT403';
  end if;
  if b.status <> 'open' then
    raise exception 'บิลนี้ปิดไปแล้ว' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where bill_id = b.id and status <> 'rejected') then
    raise exception 'บิลนี้มีการชำระเงินแล้ว แก้ส่วนลดไม่ได้' using errcode = 'P0001';
  end if;
  return b;
end $$;

-- -----------------------------------------------------------------------------
-- Discounts on a bill
-- -----------------------------------------------------------------------------

-- Free-form amount (managers). Replaces any preset; points stay.
create or replace function public.set_bill_discount(p_bill uuid, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := app.bill_for_update(p_bill, 'order.void', true);
begin
  if p_amount is null or p_amount < 0 or p_amount > b.subtotal - b.points_discount or p_amount <> round(p_amount, 2) then
    raise exception 'ส่วนลดต้องอยู่ระหว่าง 0 ถึงยอดรวม' using errcode = 'P0001';
  end if;
  if p_amount > 0 and coalesce(trim(p_reason), '') = '' then
    raise exception 'ระบุเหตุผลของส่วนลด' using errcode = 'P0001';
  end if;
  update public.bills
     set discount = p_amount + b.points_discount, discount_preset_id = null,
         discount_reason = case when p_amount > 0 then left(trim(p_reason), 200) end
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- A preset button (cashiers: bill.settle). Null takes the preset off.
create or replace function public.apply_discount_preset(p_bill uuid, p_preset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b  public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  pr public.discount_presets;
begin
  if p_preset is not null then
    select * into pr from public.discount_presets where id = p_preset and tenant_id = b.tenant_id and active;
    if not found then raise exception 'ไม่พบส่วนลดนี้' using errcode = 'PT404'; end if;
  end if;
  update public.bills
     set discount_preset_id = pr.id,
         discount = b.points_discount, -- recalc adds the preset part
         discount_reason = pr.name
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- -----------------------------------------------------------------------------
-- Members on a bill
-- -----------------------------------------------------------------------------

-- Find (or, with a name, add) the brand's member by phone. Staff who settle
-- bills can add members at the counter.
create or replace function public.member_by_phone(p_tenant uuid, p_phone text, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := app.thai_phone(p_phone);
  c public.customers;
begin
  if p_tenant not in (select app.my_tenant_ids('member.read')) then
    raise exception 'ไม่มีสิทธิ์ดูสมาชิก' using errcode = 'PT403';
  end if;
  select * into c from public.customers where tenant_id = p_tenant and phone = v_phone;
  if not found and coalesce(trim(p_name), '') <> '' then
    if not exists (select 1 from public.branches br where br.tenant_id = p_tenant
                      and br.id in (select app.my_branch_ids('bill.settle'))) then
      raise exception 'ไม่มีสิทธิ์เพิ่มสมาชิก' using errcode = 'PT403';
    end if;
    insert into public.customers (tenant_id, phone, display_name)
    values (p_tenant, v_phone, left(trim(p_name), 100)) returning * into c;
  end if;
  if c.id is null then return null; end if;
  return jsonb_build_object('id', c.id, 'name', c.display_name, 'phone', c.phone, 'points', c.points);
end $$;

-- Attach a member to a bill (null detaches; points come off with them).
create or replace function public.set_bill_member(p_bill uuid, p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := app.bill_for_discount(p_bill, 'bill.settle');
begin
  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and tenant_id = b.tenant_id) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  update public.bills
     set customer_id = p_customer,
         discount = discount - points_discount, points_redeemed = 0, points_discount = 0
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- Use some of the member's points on this bill (0 takes them off). The
-- balance is checked now and again when the bill is paid.
create or replace function public.redeem_points(p_bill uuid, p_points int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b    public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  prog public.loyalty_programs;
  bal  int;
  val  numeric;
  room numeric;
begin
  if b.customer_id is null then raise exception 'เลือกสมาชิกก่อน' using errcode = 'P0001'; end if;
  select * into prog from public.loyalty_programs where tenant_id = b.tenant_id and enabled;
  if not found then raise exception 'ร้านยังไม่เปิดใช้แต้มสะสม' using errcode = 'P0001'; end if;
  p_points := coalesce(p_points, 0);
  if p_points < 0 or (p_points > 0 and p_points < prog.min_redeem) then
    raise exception 'ใช้แต้มได้ครั้งละอย่างน้อย % แต้ม', prog.min_redeem using errcode = 'P0001';
  end if;
  select points into bal from public.customers where id = b.customer_id;
  if p_points > bal then
    raise exception 'แต้มไม่พอ (มี % แต้ม)', bal using errcode = 'P0001';
  end if;
  val := round(p_points * prog.point_value, 2);
  room := b.subtotal - (b.discount - b.points_discount);
  if val > room then
    raise exception 'ใช้แต้มได้ไม่เกินยอดบิล (สูงสุด % แต้ม)', floor(room / prog.point_value)::int using errcode = 'P0001';
  end if;
  update public.bills
     set discount = discount - points_discount + val, points_redeemed = p_points, points_discount = val
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- When a bill becomes paid: take the redeemed points, add the earned ones.
create or replace function app.bill_points_on_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  prog   public.loyalty_programs;
  bal    int;
  earned int := 0;
begin
  if new.customer_id is null then return new; end if;
  select points into bal from public.customers where id = new.customer_id for update;
  if new.points_redeemed > 0 then
    if bal < new.points_redeemed then
      raise exception 'แต้มของสมาชิกไม่พอแล้ว (เหลือ % แต้ม) ยกเลิกการใช้แต้มก่อนรับเงิน', bal using errcode = 'P0001';
    end if;
    insert into public.points_ledger (tenant_id, customer_id, bill_id, delta, kind, created_by)
    values (new.tenant_id, new.customer_id, new.id, -new.points_redeemed, 'redeem', auth.uid());
  end if;
  select * into prog from public.loyalty_programs where tenant_id = new.tenant_id and enabled;
  if found then
    earned := floor(new.total / prog.baht_per_point)::int;
    if earned > 0 then
      insert into public.points_ledger (tenant_id, customer_id, bill_id, delta, kind, created_by)
      values (new.tenant_id, new.customer_id, new.id, earned, 'earn', auth.uid());
    end if;
  end if;
  update public.customers set points = points - new.points_redeemed + earned, last_seen_at = now()
   where id = new.customer_id;
  new.points_earned := earned;
  return new;
end $$;
create trigger points_on_paid before update of status on public.bills
  for each row when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function app.bill_points_on_paid();

-- Manual correction (member.manage), with a reason.
create or replace function public.adjust_points(p_customer uuid, p_delta int, p_note text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers;
begin
  select * into c from public.customers where id = p_customer for update;
  if not found or c.tenant_id not in (select app.my_brand_tenant_ids('member.manage')) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  if coalesce(p_delta, 0) = 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'ระบุจำนวนแต้มและเหตุผล' using errcode = 'P0001';
  end if;
  if c.points + p_delta < 0 then
    raise exception 'แต้มติดลบไม่ได้ (มี % แต้ม)', c.points using errcode = 'P0001';
  end if;
  insert into public.points_ledger (tenant_id, customer_id, delta, kind, note, created_by)
  values (c.tenant_id, c.id, p_delta, 'adjust', left(trim(p_note), 200), auth.uid());
  update public.customers set points = points + p_delta where id = c.id;
  return c.points + p_delta;
end $$;

revoke execute on function app.thai_phone, app.preset_amount, app.bill_for_discount, app.bill_points_on_paid
  from public, anon, authenticated;
revoke execute on function public.apply_discount_preset, public.member_by_phone, public.set_bill_member,
  public.redeem_points, public.adjust_points from public, anon;
grant execute on function public.apply_discount_preset, public.member_by_phone, public.set_bill_member,
  public.redeem_points, public.adjust_points to authenticated;
