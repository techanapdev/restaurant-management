-- Promotions (discount codes and coupons) and member referrals.
--
--  * A promotion is a rule: percent or baht off, an optional cap, minimum bill,
--    time window, branches, total and per-member limits, members only, and
--    whether it combines with a preset/manual discount and with points.
--  * Who gets it (audience):
--      code             shared codes anyone may type ("SAVE50")
--      coupon           single-use codes, issued in batches or to one member
--      referral_friend  the new member's discount when they bring a referral code
--      referral_reward  the coupon a member gets once a friend they referred pays
--  * One promotion per bill. Its amount follows the bill like a percent preset.
--    Everything is checked when it is applied; the limits (total, per member,
--    code uses) are checked again when the bill is paid, under a lock, because
--    two open bills may hold the last use. Uses are counted from paid bills
--    only (promotion_redemptions), so an unpaid bill never spends a coupon.
--  * Referral: every member can have a code (REF + 6). A friend brings it to
--    their first bill as a member; the referral is recorded when that bill is
--    paid, and only then the referrer gets a reward coupon. Refused: referring
--    yourself, a member who has paid before or joined too long ago, a member
--    already referred, and rewards past the monthly cap.
--  * PDPA: codes and referrals hang off customers and go when a member is
--    erased; redemptions keep amounts for the books but lose the member.

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.promotions (
  id                    uuid primary key default gen_random_uuid(),
  tenant_id             uuid not null references public.tenants (id) on delete cascade,
  name                  text not null check (length(trim(name)) between 1 and 60),
  description           text check (length(description) <= 300),
  audience              text not null default 'code'
                        check (audience in ('code', 'coupon', 'referral_friend', 'referral_reward')),
  kind                  text not null check (kind in ('percent', 'amount')),
  value                 numeric(12,2) not null check (value > 0 and (kind <> 'percent' or value <= 100)),
  -- Most a percent promotion takes off one bill.
  max_discount          numeric(12,2) check (max_discount > 0),
  min_subtotal          numeric(12,2) not null default 0 check (min_subtotal >= 0),
  starts_at             timestamptz,
  ends_at               timestamptz,
  -- Paid uses across all members, and per member.
  usage_limit           int check (usage_limit > 0),
  per_customer_limit    int check (per_customer_limit > 0),
  members_only          boolean not null default false,
  combine_with_discount boolean not null default false,
  combine_with_points   boolean not null default true,
  all_branches          boolean not null default true,
  active                boolean not null default true,
  created_by            uuid references auth.users (id) default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, tenant_id),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (kind = 'percent' or max_discount is null),
  -- Referral promotions are per person by nature.
  check (audience not in ('referral_friend', 'referral_reward') or members_only)
);
create index on public.promotions (tenant_id, active, ends_at);

create table public.promotion_branches (
  promotion_id uuid not null,
  tenant_id    uuid not null,
  branch_id    uuid not null,
  primary key (promotion_id, branch_id),
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.promotion_branches (branch_id);

create table public.promotion_codes (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  promotion_id uuid not null,
  -- Upper case; "REF…" is kept for referral codes.
  code         text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{3,19}$' and code !~ '^REF'),
  -- A coupon given to one member only works on that member's bills.
  customer_id  uuid,
  -- null: unlimited (shared code); coupons are 1.
  max_uses     int check (max_uses > 0),
  uses         int not null default 0 check (uses >= 0 and (max_uses is null or uses <= max_uses)),
  source       text not null default 'manual' check (source in ('manual', 'batch', 'referral')),
  created_at   timestamptz not null default now(),
  unique (tenant_id, code),
  unique (id, tenant_id),
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete cascade,
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.promotion_codes (promotion_id);
create index on public.promotion_codes (customer_id) where customer_id is not null;

alter table public.customers
  add column referral_code text check (referral_code ~ '^REF[A-Z0-9]{6}$');
create unique index customers_tenant_referral_code on public.customers (tenant_id, referral_code)
  where referral_code is not null;
revoke update (referral_code) on public.customers from authenticated;

alter table public.bills
  add column promotion_id       uuid,
  add column promotion_code_id  uuid,
  add column promotion_discount numeric(12,2) not null default 0 check (promotion_discount >= 0),
  add column referrer_id        uuid,
  add foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id),
  add foreign key (promotion_code_id) references public.promotion_codes (id) on delete set null,
  add foreign key (referrer_id, tenant_id) references public.customers (id, tenant_id) on delete set null (referrer_id);
create index on public.bills (promotion_id) where promotion_id is not null;
create index on public.bills (referrer_id) where referrer_id is not null;

create table public.promotion_redemptions (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  branch_id    uuid not null,
  promotion_id uuid not null,
  code_id      uuid references public.promotion_codes (id) on delete set null,
  bill_id      uuid not null unique references public.bills (id),
  customer_id  uuid,
  amount       numeric(12,2) not null check (amount >= 0),
  bill_total   numeric(12,2) not null,
  created_at   timestamptz not null default now(),
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete set null (customer_id)
);
create index on public.promotion_redemptions (promotion_id, customer_id);
create index on public.promotion_redemptions (tenant_id, created_at desc);

create table public.referral_programs (
  tenant_id             uuid primary key references public.tenants (id) on delete cascade,
  enabled               boolean not null default false,
  friend_promotion_id   uuid,
  reward_promotion_id   uuid,
  -- The friend must have become a member at most this many days before.
  new_member_days       int not null default 30 check (new_member_days between 1 and 365),
  -- Rewards one member can earn per calendar month.
  monthly_reward_cap    int not null default 10 check (monthly_reward_cap between 1 and 100),
  updated_at            timestamptz not null default now(),
  foreign key (friend_promotion_id, tenant_id) references public.promotions (id, tenant_id),
  foreign key (reward_promotion_id, tenant_id) references public.promotions (id, tenant_id),
  check (not enabled or (friend_promotion_id is not null and reward_promotion_id is not null))
);

create table public.referrals (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null,
  referrer_id    uuid not null,
  referee_id     uuid not null,
  bill_id        uuid references public.bills (id) on delete set null,
  status         text not null check (status in ('rewarded', 'capped')),
  reward_code_id uuid references public.promotion_codes (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (tenant_id, referee_id),
  check (referrer_id <> referee_id),
  foreign key (referrer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade,
  foreign key (referee_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.referrals (referrer_id, created_at desc);

-- Indexes for the foreign keys above (deletes and joins).
create index on public.referral_programs (reward_promotion_id);
create index on public.referral_programs (friend_promotion_id);
create index on public.promotions (created_by);
create index on public.bills (promotion_code_id) where promotion_code_id is not null;
create index on public.promotion_redemptions (code_id);
create index on public.promotion_redemptions (branch_id);
create index on public.promotion_redemptions (customer_id);
create index on public.referrals (bill_id);
create index on public.referrals (reward_code_id);
create index on public.referrals (referee_id);

-- -----------------------------------------------------------------------------
-- Access. Promotions are brand-wide (promo.manage); staff who read bills see
-- them to show names. Codes, redemptions and referrals change only through
-- the functions below.
-- -----------------------------------------------------------------------------
alter table public.promotions enable row level security;
create policy "read promotions" on public.promotions for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('bill.read')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "add promotions" on public.promotions for insert to authenticated
  with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "edit promotions" on public.promotions for update to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
-- Never deleted (bills and reports point at them): switch them off.
revoke delete on public.promotions from authenticated;
revoke update (tenant_id, created_by, created_at) on public.promotions from authenticated;

alter table public.promotion_branches enable row level security;
create policy "read promotion branches" on public.promotion_branches for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('bill.read')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "manage promotion branches" on public.promotion_branches for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));

alter table public.promotion_codes enable row level security;
create policy "read codes" on public.promotion_codes for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
revoke insert, update, delete on public.promotion_codes from authenticated;

alter table public.promotion_redemptions enable row level security;
create policy "read redemptions" on public.promotion_redemptions for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')) or tenant_id in (select app.my_brand_tenant_ids('report.read')));
revoke insert, update, delete on public.promotion_redemptions from authenticated;

alter table public.referral_programs enable row level security;
create policy "read referral program" on public.referral_programs for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('bill.read')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "manage referral program" on public.referral_programs for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));

alter table public.referrals enable row level security;
create policy "read referrals" on public.referrals for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')) or tenant_id in (select app.my_brand_tenant_ids('report.read')));
revoke insert, update, delete on public.referrals from authenticated;

revoke all on public.promotions, public.promotion_branches, public.promotion_codes, public.promotion_redemptions,
  public.referral_programs, public.referrals from anon;

create trigger audit after insert or update or delete on public.promotions for each row execute function app.audit();
create trigger audit after insert or update or delete on public.promotion_codes for each row execute function app.audit();
create trigger audit after insert or update or delete on public.referral_programs for each row execute function app.audit();

create or replace function app.touch_promotion() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  -- The audience decides how a promotion is reached; changing it would strand
  -- codes already handed out.
  if tg_op = 'UPDATE' and new.audience <> old.audience then
    raise exception 'เปลี่ยนประเภทโปรโมชันไม่ได้ สร้างโปรโมชันใหม่แทน' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger touch before update on public.promotions for each row execute function app.touch_promotion();

-- The referral program must point at promotions made for it.
create or replace function app.check_referral_program() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.friend_promotion_id is not null and not exists (
    select 1 from public.promotions where id = new.friend_promotion_id and audience = 'referral_friend') then
    raise exception 'ส่วนลดของเพื่อนต้องเป็นโปรโมชันประเภท “เพื่อนที่ถูกชวน”' using errcode = 'P0001';
  end if;
  if new.reward_promotion_id is not null and not exists (
    select 1 from public.promotions where id = new.reward_promotion_id and audience = 'referral_reward') then
    raise exception 'รางวัลของคนชวนต้องเป็นโปรโมชันประเภท “รางวัลคนชวน”' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger check_program before insert or update on public.referral_programs
  for each row execute function app.check_referral_program();

-- -----------------------------------------------------------------------------
-- Rules
-- -----------------------------------------------------------------------------

-- What a promotion takes off a subtotal (0 below its minimum).
create or replace function app.promo_amount(p_promotion uuid, p_subtotal numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select case
           when p_subtotal < p.min_subtotal then 0
           when p.kind = 'percent' then least(round(p_subtotal * p.value / 100, 2), coalesce(p.max_discount, p_subtotal), p_subtotal)
           else least(p.value, p_subtotal)
         end
    from public.promotions p where p.id = p_promotion
$$;

-- Refuse a promotion on a bill, with a message for the cashier. p_at_payment
-- checks only the limits that another bill could use up in the meantime.
create or replace function app.promo_check(b public.bills, p public.promotions, c public.promotion_codes, p_at_payment boolean)
returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_used int;
begin
  if not p_at_payment then
    if not p.active then
      raise exception 'โปรโมชันนี้ปิดอยู่' using errcode = 'P0001';
    end if;
    if p.starts_at is not null and now() < p.starts_at then
      raise exception 'โปรโมชันนี้ยังไม่เริ่ม' using errcode = 'P0001';
    end if;
    if p.ends_at is not null and now() >= p.ends_at then
      raise exception 'โปรโมชันนี้หมดเวลาแล้ว' using errcode = 'P0001';
    end if;
    if not p.all_branches and not exists (
      select 1 from public.promotion_branches where promotion_id = p.id and branch_id = b.branch_id) then
      raise exception 'โปรโมชันนี้ใช้ที่สาขานี้ไม่ได้' using errcode = 'P0001';
    end if;
    if b.subtotal < p.min_subtotal then
      raise exception 'ยอดยังไม่ถึงขั้นต่ำ % บาท', to_char(p.min_subtotal, 'FM999,999,990.00') using errcode = 'P0001';
    end if;
    if not p.combine_with_points and b.points_redeemed > 0 then
      raise exception 'โปรโมชันนี้ใช้ร่วมกับแต้มไม่ได้ เอาแต้มออกก่อน' using errcode = 'P0001';
    end if;
    if not p.combine_with_discount and (b.discount_preset_id is not null or b.discount - b.points_discount - b.promotion_discount > 0) then
      raise exception 'โปรโมชันนี้ใช้ร่วมกับส่วนลดอื่นไม่ได้ เอาส่วนลดออกก่อน' using errcode = 'P0001';
    end if;
  end if;
  if p.members_only and b.customer_id is null then
    raise exception 'โปรโมชันนี้สำหรับสมาชิก เลือกสมาชิกก่อน' using errcode = 'P0001';
  end if;
  if c.id is not null then
    if c.customer_id is not null and c.customer_id is distinct from b.customer_id then
      raise exception 'คูปองนี้เป็นของสมาชิกคนอื่น' using errcode = 'P0001';
    end if;
    if c.max_uses is not null and c.uses >= c.max_uses then
      raise exception 'โค้ดนี้ถูกใช้ไปแล้ว' using errcode = 'P0001';
    end if;
  end if;
  if p.usage_limit is not null then
    select count(*) into v_used from public.promotion_redemptions where promotion_id = p.id;
    if v_used >= p.usage_limit then
      raise exception 'โปรโมชันนี้ถูกใช้ครบจำนวนแล้ว' using errcode = 'P0001';
    end if;
  end if;
  if p.per_customer_limit is not null and b.customer_id is not null then
    select count(*) into v_used from public.promotion_redemptions where promotion_id = p.id and customer_id = b.customer_id;
    if v_used >= p.per_customer_limit then
      raise exception 'สมาชิกคนนี้ใช้โปรโมชันนี้ครบ % ครั้งแล้ว', p.per_customer_limit using errcode = 'P0001';
    end if;
  end if;
end $$;

-- Why a member cannot use a referral code (null when they can).
create or replace function app.referral_problem(p_tenant uuid, p_referrer uuid, p_friend uuid, p_bill uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  prog public.referral_programs;
  f    public.customers;
begin
  select * into prog from public.referral_programs where tenant_id = p_tenant and enabled;
  if not found then return 'ร้านยังไม่เปิดระบบชวนเพื่อน'; end if;
  if p_friend is null then return 'เลือกสมาชิก (เพื่อนที่ถูกชวน) ก่อนใส่โค้ดชวนเพื่อน'; end if;
  if p_friend = p_referrer then return 'ใช้โค้ดชวนเพื่อนของตัวเองไม่ได้'; end if;
  select * into f from public.customers where id = p_friend;
  if exists (select 1 from public.referrals where tenant_id = p_tenant and referee_id = p_friend) then
    return 'สมาชิกนี้เคยใช้โค้ดชวนเพื่อนแล้ว';
  end if;
  if exists (select 1 from public.bills where customer_id = p_friend and status = 'paid' and id <> coalesce(p_bill, id)) then
    return 'โค้ดชวนเพื่อนใช้ได้กับบิลแรกของสมาชิกใหม่เท่านั้น';
  end if;
  if f.first_seen_at < now() - make_interval(days => prog.new_member_days) then
    return format('โค้ดชวนเพื่อนใช้ได้กับสมาชิกที่สมัครไม่เกิน %s วัน', prog.new_member_days);
  end if;
  return null;
end $$;

-- Recomputed whenever the bill's lines change: the preset or manual part, the
-- promotion part and the points part; the whole never exceeds the subtotal.
create or replace function app.recalc_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b     public.bills;
  p     record;
  sub   numeric;
  promo numeric := 0;
  other numeric;
  t     record;
begin
  select * into b from public.bills where id = p_bill;
  select * into p from app.bill_policy(b.branch_id);
  select coalesce(sum(amount), 0) into sub from public.bill_lines where bill_id = p_bill;
  if b.promotion_id is not null then
    promo := coalesce(app.promo_amount(b.promotion_id, sub), 0);
  end if;
  other := case when b.discount_preset_id is not null
                then coalesce(app.preset_amount(b.discount_preset_id, sub), 0)
                else greatest(b.discount - b.points_discount - b.promotion_discount, 0) end;
  select * into t from app.compute_totals(sub, least(other + promo + b.points_discount, sub), p.vat_mode, p.vat_rate, p.service_rate);
  update public.bills
     set subtotal = t.subtotal, discount = t.discount, promotion_discount = least(promo, t.discount),
         service_charge = t.service_charge, vat = t.vat, total = t.total
   where id = p_bill;
end $$;

-- As in 0021, and a promotion must also come off before splitting or merging
-- (it would be counted on one part while the others keep its discount).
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
  if p_perm = 'bill.settle' and p_unpaid and b.promotion_id is not null then
    raise exception 'เอาโปรโมชันออกจากบิลนี้ก่อน แล้วค่อยแยกหรือรวมบิล' using errcode = 'P0001';
  end if;
  return b;
end $$;

-- -----------------------------------------------------------------------------
-- Existing discount functions, now aware of the promotion part
-- -----------------------------------------------------------------------------
create or replace function public.set_bill_discount(p_bill uuid, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := app.bill_for_update(p_bill, 'order.void', true);
begin
  if p_amount is null or p_amount < 0 or p_amount > b.subtotal - b.points_discount - b.promotion_discount
     or p_amount <> round(p_amount, 2) then
    raise exception 'ส่วนลดต้องอยู่ระหว่าง 0 ถึงยอดรวม' using errcode = 'P0001';
  end if;
  if p_amount > 0 and coalesce(trim(p_reason), '') = '' then
    raise exception 'ระบุเหตุผลของส่วนลด' using errcode = 'P0001';
  end if;
  if p_amount > 0 and b.promotion_id is not null
     and not (select combine_with_discount from public.promotions where id = b.promotion_id) then
    raise exception 'โปรโมชันในบิลนี้ใช้ร่วมกับส่วนลดอื่นไม่ได้ เอาโปรโมชันออกก่อน' using errcode = 'P0001';
  end if;
  update public.bills
     set discount = p_amount + b.points_discount + b.promotion_discount, discount_preset_id = null,
         discount_reason = case when p_amount > 0 then left(trim(p_reason), 200) end
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

create or replace function public.apply_discount_preset(p_bill uuid, p_preset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b  public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  pr public.discount_presets;
begin
  if p_preset is not null then
    select * into pr from public.discount_presets where id = p_preset and tenant_id = b.tenant_id and active;
    if not found then raise exception 'ไม่พบส่วนลดนี้' using errcode = 'PT404'; end if;
    if b.promotion_id is not null
       and not (select combine_with_discount from public.promotions where id = b.promotion_id) then
      raise exception 'โปรโมชันในบิลนี้ใช้ร่วมกับส่วนลดอื่นไม่ได้ เอาโปรโมชันออกก่อน' using errcode = 'P0001';
    end if;
  end if;
  update public.bills
     set discount_preset_id = pr.id,
         discount = b.points_discount + b.promotion_discount, -- recalc adds the preset part
         discount_reason = pr.name
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- A new member on the bill: points come off, and so does a promotion that
-- belonged to the previous member (coupon, members only, or a referral).
create or replace function public.set_bill_member(p_bill uuid, p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b    public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  drop_promo boolean;
begin
  if p_customer is not null and not exists (select 1 from public.customers where id = p_customer and tenant_id = b.tenant_id) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  drop_promo := b.promotion_id is not null and p_customer is distinct from b.customer_id and (
    b.referrer_id is not null
    or (select members_only from public.promotions where id = b.promotion_id)
    or exists (select 1 from public.promotion_codes where id = b.promotion_code_id and customer_id is not null));
  update public.bills
     set customer_id = p_customer,
         discount = discount - points_discount - case when drop_promo then promotion_discount else 0 end,
         points_redeemed = 0, points_discount = 0,
         promotion_id = case when drop_promo then null else promotion_id end,
         promotion_code_id = case when drop_promo then null else promotion_code_id end,
         promotion_discount = case when drop_promo then 0 else promotion_discount end,
         referrer_id = case when drop_promo then null else referrer_id end
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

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
  if p_points > 0 and b.promotion_id is not null
     and not (select combine_with_points from public.promotions where id = b.promotion_id) then
    raise exception 'โปรโมชันในบิลนี้ใช้ร่วมกับแต้มไม่ได้' using errcode = 'P0001';
  end if;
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

-- -----------------------------------------------------------------------------
-- At the counter
-- -----------------------------------------------------------------------------

-- Apply a code to an open, unpaid bill: a promotion code, a coupon, or a
-- member's referral code (REF…). Replaces any promotion already on it.
create or replace function public.apply_promo_code(p_bill uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b        public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  v_code   text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  p        public.promotions;
  c        public.promotion_codes;
  referrer public.customers;
  problem  text;
begin
  if v_code = '' or length(v_code) > 20 then
    raise exception 'ใส่โค้ด' using errcode = 'P0001';
  end if;
  -- Clear the current promotion first so the checks see the bill without it.
  b.discount := b.discount - b.promotion_discount;
  b.promotion_discount := 0;
  b.promotion_id := null;

  if v_code ~ '^REF' then
    select * into referrer from public.customers where tenant_id = b.tenant_id and referral_code = v_code;
    if not found then raise exception 'ไม่พบโค้ดนี้' using errcode = 'P0001'; end if;
    problem := app.referral_problem(b.tenant_id, referrer.id, b.customer_id, b.id);
    if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
    select p2.* into p from public.referral_programs r join public.promotions p2 on p2.id = r.friend_promotion_id
     where r.tenant_id = b.tenant_id;
  else
    select * into c from public.promotion_codes where tenant_id = b.tenant_id and code = v_code;
    if not found then raise exception 'ไม่พบโค้ดนี้' using errcode = 'P0001'; end if;
    select * into p from public.promotions where id = c.promotion_id;
    if p.audience = 'referral_friend' then raise exception 'ไม่พบโค้ดนี้' using errcode = 'P0001'; end if;
  end if;

  perform app.promo_check(b, p, c, false);
  update public.bills
     set discount = b.discount, promotion_id = p.id, promotion_code_id = c.id, promotion_discount = 0,
         referrer_id = referrer.id
   where id = b.id;
  perform app.recalc_bill(b.id);
  return jsonb_build_object('promotion', p.name,
    'amount', (select promotion_discount from public.bills where id = b.id));
end $$;

create or replace function public.remove_promo(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := app.bill_for_discount(p_bill, 'bill.settle');
begin
  update public.bills
     set discount = discount - promotion_discount, promotion_id = null, promotion_code_id = null,
         promotion_discount = 0, referrer_id = null
   where id = b.id;
  perform app.recalc_bill(b.id);
end $$;

-- A member's own code to share; made the first time it is asked for.
create or replace function public.member_referral_code(p_customer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c    public.customers;
  code text;
begin
  select * into c from public.customers where id = p_customer for update;
  if not found or c.tenant_id not in (select app.my_tenant_ids('member.read')) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  if not exists (select 1 from public.referral_programs where tenant_id = c.tenant_id and enabled) then
    raise exception 'ร้านยังไม่เปิดระบบชวนเพื่อน' using errcode = 'P0001';
  end if;
  if c.referral_code is not null then return c.referral_code; end if;
  loop
    code := 'REF' || app.random_code(6);
    exit when not exists (select 1 from public.customers where tenant_id = c.tenant_id and referral_code = code);
  end loop;
  update public.customers set referral_code = code where id = c.id;
  return code;
end $$;

-- Coupons a member holds that still have uses left (for the counter).
create or replace function public.member_coupons(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                               'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at)
                            order by p.ends_at nulls last, c.created_at), '[]'::jsonb)
    from public.promotion_codes c
    join public.promotions p on p.id = c.promotion_id
    join public.customers cu on cu.id = c.customer_id
   where c.customer_id = p_customer
     and cu.tenant_id in (select app.my_tenant_ids('member.read'))
     and p.active and (p.ends_at is null or p.ends_at > now())
     and (c.max_uses is null or c.uses < c.max_uses)
$$;

-- Unambiguous upper-case letters and digits (no 0/O, 1/I/L).
create or replace function app.random_code(p_len int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
    from generate_series(1, p_len)
$$;

-- -----------------------------------------------------------------------------
-- When a bill is paid: record the use, spend the code, and settle a referral.
-- -----------------------------------------------------------------------------
create or replace function app.bill_promo_on_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p       public.promotions;
  c       public.promotion_codes;
  prog    public.referral_programs;
  problem text;
  rewards int;
  reward  uuid;
  v_code  text;
begin
  if new.promotion_id is null then return new; end if;
  -- One payment at a time per promotion, so the last use goes to one bill.
  select * into p from public.promotions where id = new.promotion_id for update;
  if new.promotion_code_id is not null then
    select * into c from public.promotion_codes where id = new.promotion_code_id for update;
  end if;
  if new.subtotal < p.min_subtotal then
    raise exception 'ยอดไม่ถึงขั้นต่ำของโปรโมชัน “%” เอาโปรโมชันออกก่อนรับเงิน', p.name using errcode = 'P0001';
  end if;
  begin
    perform app.promo_check(new, p, c, true);
  exception when sqlstate 'P0001' then
    raise exception '% เอาโปรโมชันออกก่อนรับเงิน', sqlerrm using errcode = 'P0001';
  end;

  insert into public.promotion_redemptions (tenant_id, branch_id, promotion_id, code_id, bill_id, customer_id, amount, bill_total)
  values (new.tenant_id, new.branch_id, p.id, c.id, new.id, new.customer_id, new.promotion_discount, new.total);
  if c.id is not null then
    update public.promotion_codes set uses = uses + 1 where id = c.id;
  end if;

  if new.referrer_id is not null then
    problem := app.referral_problem(new.tenant_id, new.referrer_id, new.customer_id, new.id);
    if problem is not null then
      raise exception '% เอาโปรโมชันออกก่อนรับเงิน', problem using errcode = 'P0001';
    end if;
    select * into prog from public.referral_programs where tenant_id = new.tenant_id;
    perform 1 from public.customers where id = new.referrer_id for update;
    select count(*) into rewards from public.referrals
     where referrer_id = new.referrer_id and status = 'rewarded'
       and created_at >= date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
    if rewards < prog.monthly_reward_cap then
      loop
        v_code := 'RW' || app.random_code(8);
        exit when not exists (select 1 from public.promotion_codes where tenant_id = new.tenant_id and code = v_code);
      end loop;
      insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
      values (new.tenant_id, prog.reward_promotion_id, v_code, new.referrer_id, 1, 'referral')
      returning id into reward;
    end if;
    insert into public.referrals (tenant_id, referrer_id, referee_id, bill_id, status, reward_code_id)
    values (new.tenant_id, new.referrer_id, new.customer_id, new.id,
            case when reward is null then 'capped' else 'rewarded' end, reward);
  end if;
  return new;
end $$;
create trigger promo_on_paid before update of status on public.bills
  for each row when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function app.bill_promo_on_paid();

-- -----------------------------------------------------------------------------
-- For the owner
-- -----------------------------------------------------------------------------

-- Add a shared code to a promotion (audience 'code').
create or replace function public.add_promo_code(p_promotion uuid, p_code text, p_max_uses int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p      public.promotions;
  v_id   uuid;
  v_code text := upper(trim(coalesce(p_code, '')));
begin
  select * into p from public.promotions where promotions.id = p_promotion;
  if not found or p.tenant_id not in (select app.my_brand_tenant_ids('promo.manage')) then
    raise exception 'ไม่พบโปรโมชัน' using errcode = 'PT404';
  end if;
  if p.audience <> 'code' then
    raise exception 'โปรโมชันประเภทนี้ไม่ใช้โค้ดร่วม' using errcode = 'P0001';
  end if;
  if v_code !~ '^[A-Z0-9][A-Z0-9-]{3,19}$' or v_code ~ '^(REF|RW)' then
    raise exception 'โค้ดใช้ A-Z 0-9 และ - ยาว 4-20 ตัว และขึ้นต้นด้วย REF หรือ RW ไม่ได้' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.promotion_codes where tenant_id = p.tenant_id and code = v_code) then
    raise exception 'มีโค้ดนี้อยู่แล้ว' using errcode = 'P0001';
  end if;
  insert into public.promotion_codes (tenant_id, promotion_id, code, max_uses, source)
  values (p.tenant_id, p.id, v_code, p_max_uses, 'manual') returning promotion_codes.id into v_id;
  return v_id;
end $$;

-- Issue single-use coupons (audience 'coupon'): a batch to hand out, or one per
-- listed member. Returns the new codes.
create or replace function public.issue_coupons(p_promotion uuid, p_count int, p_customers uuid[] default null)
returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  p     public.promotions;
  codes text[] := '{}';
  v     text;
  who   uuid;
  n     int;
begin
  select * into p from public.promotions where id = p_promotion;
  if not found or p.tenant_id not in (select app.my_brand_tenant_ids('promo.manage')) then
    raise exception 'ไม่พบโปรโมชัน' using errcode = 'PT404';
  end if;
  if p.audience <> 'coupon' then
    raise exception 'ออกคูปองได้เฉพาะโปรโมชันประเภทคูปอง' using errcode = 'P0001';
  end if;
  n := coalesce(cardinality(p_customers), p_count);
  if n is null or n < 1 or n > 500 then
    raise exception 'ออกคูปองได้ครั้งละ 1-500 ใบ' using errcode = 'P0001';
  end if;
  if p_customers is not null and exists (
    select 1 from unnest(p_customers) u(cid)
     where not exists (select 1 from public.customers where id = u.cid and tenant_id = p.tenant_id)) then
    raise exception 'ไม่พบสมาชิกบางคน' using errcode = 'PT404';
  end if;
  for i in 1..n loop
    loop
      v := 'C' || app.random_code(7);
      exit when not exists (select 1 from public.promotion_codes where tenant_id = p.tenant_id and code = v);
    end loop;
    who := case when p_customers is not null then p_customers[i] end;
    insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
    values (p.tenant_id, p.id, v, who, 1, 'batch');
    codes := codes || v;
  end loop;
  return codes;
end $$;

-- Use of promotions and referrals over a period (brand-wide).
create or replace function public.promotion_report(p_tenant uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant not in (select app.my_brand_tenant_ids('report.read'))
     and p_tenant not in (select app.my_brand_tenant_ids('promo.manage')) then
    raise exception 'ไม่มีสิทธิ์ดูรายงาน' using errcode = 'PT403';
  end if;
  if p_to <= p_from or p_to - p_from > interval '366 days' then
    raise exception 'ช่วงเวลาไม่ถูกต้อง (ไม่เกิน 1 ปี)' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'promotions', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'audience', p.audience,
                                          'uses', x.uses, 'discount', x.discount, 'sales', x.sales, 'members', x.members)
                       order by x.discount desc)
        from (select promotion_id, count(*) as uses, sum(amount) as discount, sum(bill_total) as sales,
                     count(distinct customer_id) as members
                from public.promotion_redemptions
               where tenant_id = p_tenant and created_at >= p_from and created_at < p_to
               group by promotion_id) x
        join public.promotions p on p.id = x.promotion_id), '[]'::jsonb),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('branchId', br.id, 'name', br.name, 'uses', x.uses, 'discount', x.discount)
                       order by x.discount desc)
        from (select branch_id, count(*) as uses, sum(amount) as discount
                from public.promotion_redemptions
               where tenant_id = p_tenant and created_at >= p_from and created_at < p_to
               group by branch_id) x
        join public.branches br on br.id = x.branch_id), '[]'::jsonb),
    'referrals', (
      select jsonb_build_object('total', count(*),
                                'rewarded', count(*) filter (where status = 'rewarded'),
                                'capped', count(*) filter (where status = 'capped'),
                                'referrers', count(distinct referrer_id))
        from public.referrals
       where tenant_id = p_tenant and created_at >= p_from and created_at < p_to));
end $$;

revoke execute on function app.promo_amount, app.promo_check, app.referral_problem, app.random_code,
  app.bill_promo_on_paid, app.touch_promotion, app.check_referral_program from public, anon, authenticated;
revoke execute on function public.apply_promo_code, public.remove_promo, public.member_referral_code,
  public.member_coupons, public.add_promo_code, public.issue_coupons, public.promotion_report from public, anon;
grant execute on function public.apply_promo_code, public.remove_promo, public.member_referral_code,
  public.member_coupons, public.add_promo_code, public.issue_coupons, public.promotion_report to authenticated;
