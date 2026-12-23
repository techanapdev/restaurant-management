-- Member levels a shop names itself (MB4, MB5) and a LINE menu per level (MB6).
-- A level is never stored on the member: it follows from what they paid in the last 12 months (bills paid
-- and not cancelled, less credit notes), so cancelling a bill or a year going by puts it right without a job.
-- The bill being paid earns points at the level held before it.

create table public.member_tiers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 30),
  /** Baht paid in the last 12 months to be at this level; 0 is where every member starts. */
  min_spend numeric(12,2) not null check (min_spend >= 0),
  points_multiplier numeric(3,2) not null default 1 check (points_multiplier between 1 and 5),
  /** What the shop gives by hand, in its own words. */
  perks text check (length(perks) <= 300),
  /** A coupon each member of the level gets in their birthday month. */
  birthday_promotion_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id),
  unique (tenant_id, min_spend),
  unique (tenant_id, name),
  foreign key (birthday_promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete set null (birthday_promotion_id)
);
create index on public.member_tiers (birthday_promotion_id) where birthday_promotion_id is not null;

/** Promotions, coupons and rewards for this level and those above it. */
alter table public.promotions add column min_tier_id uuid,
  add constraint promotions_min_tier_fkey foreign key (min_tier_id, tenant_id) references public.member_tiers (id, tenant_id),
  add constraint promotions_tier_check check (min_tier_id is null or (members_only and audience in ('code', 'coupon')));
create index on public.promotions (min_tier_id) where min_tier_id is not null;

/** A coupon of its own that ends before its promotion does (birthdays). */
alter table public.promotion_codes add column expires_at timestamptz;
alter table public.promotion_codes drop constraint promotion_codes_source_check,
  add constraint promotion_codes_source_check check (source in ('manual', 'batch', 'referral', 'reward', 'birthday'));

/** One birthday coupon a year, however often the birthday is changed. */
create table public.member_birthday_gifts (
  customer_id uuid not null,
  tenant_id uuid not null,
  year int not null,
  code_id uuid references public.promotion_codes (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (customer_id, year),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.member_birthday_gifts (code_id);

/** The shop's rich menus in LINE: one for everyone (no level) and one per level. */
create table public.line_menus (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  tier_id uuid,
  rich_menu_id text not null check (rich_menu_id ~ '^richmenu-[A-Za-z0-9-]{1,80}$'),
  image_path text not null check (image_path ~ ('^' || tenant_id::text || '/line-menu/[A-Za-z0-9._-]{1,80}$')),
  buttons text[] not null,
  updated_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, tier_id),
  foreign key (tier_id, tenant_id) references public.member_tiers (id, tenant_id)
);
create index on public.line_menus (tier_id) where tier_id is not null;

/** The menu each member was last given, so only changes go to LINE. Server only. */
create table public.line_menu_links (
  customer_id uuid primary key,
  tenant_id uuid not null,
  rich_menu_id text,
  linked_at timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.line_menu_links (tenant_id);

-- A member's bills of the last year, for every level lookup.
create index bills_member_spend_idx on public.bills (customer_id, closed_at) include (total) where status = 'paid' and customer_id is not null;

create or replace function app.member_tier_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.member_tiers where tenant_id = new.tenant_id) >= 10 then
    raise exception 'มีระดับสมาชิกได้ไม่เกิน 10 ระดับ' using errcode = 'P0001';
  end if;
  if new.birthday_promotion_id is not null
     and not exists (select 1 from public.promotions where id = new.birthday_promotion_id and tenant_id = new.tenant_id and audience = 'coupon') then
    raise exception 'ของขวัญวันเกิดต้องเป็นโปรโมชันประเภทคูปอง' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger rules before insert or update on public.member_tiers for each row execute function app.member_tier_rules();
create trigger audit after insert or update or delete on public.member_tiers for each row execute function app.audit();
create trigger audit after insert or update or delete on public.line_menus for each row execute function app.audit();

alter table public.member_tiers enable row level security;
alter table public.member_birthday_gifts enable row level security;
alter table public.line_menus enable row level security;
alter table public.line_menu_links enable row level security;
revoke all on public.member_tiers, public.member_birthday_gifts, public.line_menus, public.line_menu_links from anon, authenticated;
grant select, insert, update, delete on public.member_tiers, public.line_menus to authenticated;
create policy "read tiers" on public.member_tiers for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('member.read')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "add tiers" on public.member_tiers for insert to authenticated with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "edit tiers" on public.member_tiers for update to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage'))) with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "remove tiers" on public.member_tiers for delete to authenticated using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "manage line menus" on public.line_menus to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage'))) with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));

-- ---------- What level someone is at ----------

/** Paid in the last 12 months. `p_ids` null: everyone in the shop who paid anything. */
create or replace function app.member_spend(p_tenant uuid, p_ids uuid[]) returns table (customer_id uuid, spend numeric)
language sql stable security definer set search_path = '' as $$
  select b.customer_id, sum(b.total - coalesce(n.total, 0))
    from public.bills b
    left join lateral (select sum(c.total) as total from public.credit_notes c where c.bill_id = b.id) n on true
   where b.tenant_id = p_tenant and b.status = 'paid' and b.voided_at is null and b.closed_at >= now() - interval '12 months'
     and b.customer_id is not null and (p_ids is null or b.customer_id = any (p_ids))
   group by b.customer_id
$$;

create or replace function app.tier_at(p_tenant uuid, p_spend numeric) returns public.member_tiers
language sql stable security definer set search_path = '' as $$
  select t.* from public.member_tiers t where t.tenant_id = p_tenant and t.min_spend <= coalesce(p_spend, 0) order by t.min_spend desc limit 1
$$;

/** A member's level; for nobody (null), where a new member starts. */
create or replace function app.tier_of(p_tenant uuid, p_customer uuid) returns public.member_tiers
language sql stable security definer set search_path = '' as $$
  select app.tier_at(p_tenant, (select s.spend from app.member_spend(p_tenant, array[p_customer]) s))
$$;

/** Is the member at this level or above? No level asked for: always. */
create or replace function app.tier_ok(p_tenant uuid, p_customer uuid, p_min uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_min is null or coalesce((app.tier_of(p_tenant, p_customer)).min_spend >= (select min_spend from public.member_tiers where id = p_min), false)
$$;

create or replace function app.tier_only(p_min uuid) returns text
language sql stable security definer set search_path = '' as $$
  select format('สำหรับสมาชิกระดับ %s ขึ้นไป', (select name from public.member_tiers where id = p_min))
$$;

/** Levels for the member list; for staff who may read members. */
create or replace function app.tiers_of_members(p_tenant uuid, p_ids uuid[]) returns table (customer_id uuid, tier_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select c.id, t.id, t.name
    from public.customers c
    left join app.member_spend(p_tenant, p_ids) s on s.customer_id = c.id
    cross join lateral app.tier_at(p_tenant, s.spend) t
   where c.tenant_id = p_tenant and (p_ids is null or c.id = any (p_ids)) and t.id is not null
     and p_tenant in (select app.my_tenant_ids('member.read'))
$$;

/** For the counter: a member's level and how many times the usual points it earns. Null: no levels. */
create or replace function public.member_tier(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'multiplier', t.points_multiplier)
    from public.customers c cross join lateral app.tier_of(c.tenant_id, c.id) t
   where c.id = p_customer and t.id is not null and c.tenant_id in (select app.my_tenant_ids('member.read'))
$$;

/** What a member sees of the levels. Null while the shop has none. */
create or replace function app.tier_card(p_tenant uuid, p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_spend numeric := coalesce((select s.spend from app.member_spend(p_tenant, array[p_customer]) s), 0);
  t public.member_tiers := app.tier_at(p_tenant, v_spend);
begin
  if not exists (select 1 from public.member_tiers where tenant_id = p_tenant) then return null; end if;
  return jsonb_build_object('name', t.name, 'spend', v_spend,
    'next', (select jsonb_build_object('name', n.name, 'missing', n.min_spend - v_spend) from public.member_tiers n
              where n.tenant_id = p_tenant and n.min_spend > v_spend order by n.min_spend limit 1),
    'levels', (select jsonb_agg(jsonb_build_object('name', l.name, 'minSpend', l.min_spend, 'multiplier', l.points_multiplier, 'perks', l.perks,
                                 'birthday', (select p.name from public.promotions p where p.id = l.birthday_promotion_id and p.active and (p.ends_at is null or p.ends_at > now())))
                                 order by l.min_spend) from public.member_tiers l where l.tenant_id = p_tenant));
end $$;

/** The level's birthday coupon, once a year, good until the month ends. Given when the member opens their page. */
create or replace function app.give_birthday_coupon(c public.customers) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  p       public.promotions;
  v_code  text;
  v_id    uuid;
begin
  if not exists (select 1 from public.customer_profiles f where f.customer_id = c.id and extract(month from f.birthday) = extract(month from v_today)) then return; end if;
  select * into p from public.promotions where id = (app.tier_of(c.tenant_id, c.id)).birthday_promotion_id;
  if p.id is null or not p.active or p.starts_at > now() or p.ends_at <= now()
     or (p.per_customer_limit is not null and p.per_customer_limit <=
         (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id and r.customer_id = c.id)) then return; end if;
  insert into public.member_birthday_gifts (customer_id, tenant_id, year) values (c.id, c.tenant_id, extract(year from v_today)::int) on conflict do nothing;
  if not found then return; end if;
  loop
    v_code := 'C' || app.random_code(7);
    exit when not exists (select 1 from public.promotion_codes where tenant_id = c.tenant_id and code = v_code);
  end loop;
  insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source, expires_at)
  values (c.tenant_id, p.id, v_code, c.id, 1, 'birthday', (date_trunc('month', v_today::timestamp) + interval '1 month') at time zone 'Asia/Bangkok')
  returning id into v_id;
  update public.member_birthday_gifts set code_id = v_id where customer_id = c.id and year = extract(year from v_today)::int;
end $$;

-- ---------- Which LINE menu members should have ----------

/**
 * Members whose menu in LINE is not the one of their level (null: back to the shop's usual one). Asking for one
 * member also repeats a link older than a day: LINE says yes to people who have not added the shop yet.
 */
create or replace function public.line_menu_changes(p_tenant uuid, p_customer uuid default null, p_limit int default 500) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('customerId', x.id, 'to', x.line_user_id, 'menu', x.want)), '[]'::jsonb) from (
    select c.id, c.line_user_id, m.rich_menu_id as want
      from public.customers c
      left join app.member_spend(p_tenant, case when p_customer is not null then array[p_customer] end) s on s.customer_id = c.id
      cross join lateral app.tier_at(p_tenant, s.spend) t
      left join public.line_menus m on m.tenant_id = p_tenant and m.tier_id = t.id
      left join public.line_menu_links k on k.customer_id = c.id
     where c.tenant_id = p_tenant and c.line_user_id is not null and (p_customer is null or c.id = p_customer)
       and (k.rich_menu_id is distinct from m.rich_menu_id
            or (p_customer is not null and m.rich_menu_id is not null and k.linked_at < now() - interval '1 day'))
     order by c.id limit least(greatest(p_limit, 1), 500)) x
$$;

create or replace function public.line_menu_linked(p_tenant uuid, p_menu text, p_customers uuid[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.line_menu_links (customer_id, tenant_id, rich_menu_id)
  select c.id, c.tenant_id, p_menu from public.customers c where c.tenant_id = p_tenant and c.id = any (p_customers)
  on conflict (customer_id) do update set rich_menu_id = excluded.rich_menu_id, linked_at = now()
$$;

-- ---------- Rules that now know about levels ----------

CREATE OR REPLACE FUNCTION app.bill_points_on_paid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    -- The level held before this bill: it is not counted as paid yet.
    earned := floor(new.total * coalesce((app.tier_of(new.tenant_id, new.customer_id)).points_multiplier, 1) / prog.baht_per_point)::int;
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

CREATE OR REPLACE FUNCTION app.promo_check(b bills, p promotions, c promotion_codes, p_at_payment boolean)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_used  int;
  problem text;
begin
  if not p_at_payment then
    problem := app.promo_closed(p, b.branch_id);
    if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
    if b.subtotal < p.min_subtotal then
      raise exception 'ยอดยังไม่ถึงขั้นต่ำ % บาท', to_char(p.min_subtotal, 'FM999,999,990.00') using errcode = 'P0001';
    end if;
    -- A coupon in a member's name was theirs when they got it; anything else is checked now.
    if c.customer_id is null and b.customer_id is not null and not app.tier_ok(b.tenant_id, b.customer_id, p.min_tier_id) then
      raise exception '%', app.tier_only(p.min_tier_id) using errcode = 'P0001';
    end if;
    if c.expires_at <= now() then raise exception 'คูปองนี้หมดอายุแล้ว' using errcode = 'P0001'; end if;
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
  if c.customer_id is not null and c.customer_id is distinct from b.customer_id then
    raise exception 'คูปองนี้เป็นของสมาชิกคนอื่น' using errcode = 'P0001';
  end if;
  problem := app.promo_used_up(p, c);
  if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
  if p.per_customer_limit is not null and b.customer_id is not null then
    select count(*) into v_used from public.promotion_redemptions where promotion_id = p.id and customer_id = b.customer_id;
    if v_used >= p.per_customer_limit then
      raise exception 'สมาชิกคนนี้ใช้โปรโมชันนี้ครบ % ครั้งแล้ว', p.per_customer_limit using errcode = 'P0001';
    end if;
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.line_save_code(p_tenant uuid, p_line_user_id text, p_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  c       public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_tries public.member_code_tries;
  k       public.promotion_codes;
  p       public.promotions;
  problem text;
begin
  if v_code ~ '^REF' then return 'โค้ดนี้เป็นโค้ดชวนเพื่อน เปิดจากลิงก์ที่เพื่อนส่งให้'; end if;
  insert into public.member_code_tries (customer_id, tenant_id) values (c.id, p_tenant) on conflict (customer_id) do nothing;
  select * into v_tries from public.member_code_tries where customer_id = c.id for update;
  if v_tries.since < now() - interval '1 hour' then
    update public.member_code_tries set bad_tries = 0, since = now() where customer_id = c.id;
    v_tries.bad_tries := 0;
  end if;
  if v_tries.bad_tries >= 10 then return 'ลองโค้ดผิดหลายครั้งแล้ว รออีกสักพักแล้วลองใหม่'; end if;

  select * into k from public.promotion_codes
   where tenant_id = p_tenant and code = v_code and (customer_id is null or customer_id = c.id) for update;
  if found then
    if k.customer_id = c.id then return null; end if;
    select * into p from public.promotions where id = k.promotion_id and audience in ('code', 'coupon');
  end if;
  if p.id is null then
    update public.member_code_tries set bad_tries = bad_tries + 1 where customer_id = c.id;
    return 'ไม่พบโค้ดนี้';
  end if;
  -- Any branch of the promotion will do here; the counter checks the branch.
  problem := coalesce(app.promo_closed(p, (select branch_id from public.promotion_branches where promotion_id = p.id limit 1)), app.promo_used_up(p, k));
  if problem is null and not app.tier_ok(p_tenant, c.id, p.min_tier_id) then problem := app.tier_only(p.min_tier_id); end if;
  if problem is not null then return problem; end if;
  if p.audience = 'coupon' then
    update public.promotion_codes set customer_id = c.id where id = k.id;
  else
    insert into public.member_saved_codes (customer_id, code_id, tenant_id) values (c.id, k.id, p_tenant) on conflict do nothing;
  end if;
  return null;
end $$;

CREATE OR REPLACE FUNCTION public.line_redeem_reward(p_tenant uuid, p_line_user_id text, p_reward uuid, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  c      public.customers := app.line_customer(p_tenant, p_line_user_id);
  r      public.rewards;
  p      public.promotions;
  v_code text;
  v_id   uuid;
begin
  select * into c from public.customers where id = c.id for update;  -- one swap at a time per member
  if exists (select 1 from public.reward_redemptions where id = p_request and customer_id = c.id) then return; end if;
  select * into r from public.rewards where id = p_reward and tenant_id = p_tenant and active for update;
  if not found then raise exception 'ของรางวัลนี้ไม่มีแล้ว' using errcode = 'P0001'; end if;
  select * into p from public.promotions where id = r.promotion_id;
  if not p.active or p.starts_at > now() or p.ends_at <= now() then
    raise exception 'ของรางวัลนี้หมดเวลาแล้ว' using errcode = 'P0001';
  end if;
  if not app.tier_ok(p_tenant, c.id, p.min_tier_id) then raise exception '%', app.tier_only(p.min_tier_id) using errcode = 'P0001'; end if;
  if r.stock = 0 then raise exception 'ของรางวัลนี้หมดแล้ว' using errcode = 'P0001'; end if;
  if c.points < r.points then
    raise exception 'แต้มไม่พอ ต้องใช้ % แต้ม', r.points using errcode = 'P0001';
  end if;
  loop
    v_code := 'C' || app.random_code(7);
    exit when not exists (select 1 from public.promotion_codes where tenant_id = p_tenant and code = v_code);
  end loop;
  insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
  values (p_tenant, p.id, v_code, c.id, 1, 'reward') returning id into v_id;
  insert into public.reward_redemptions (id, tenant_id, customer_id, promotion_id, code_id, points)
  values (p_request, p_tenant, c.id, p.id, v_id, r.points);
  insert into public.points_ledger (tenant_id, customer_id, delta, kind, note) values (p_tenant, c.id, -r.points, 'redeem', left('แลก ' || p.name, 200));
  update public.customers set points = points - r.points where id = c.id;
  update public.rewards set stock = stock - 1 where id = r.id and stock is not null;
end $$;

CREATE OR REPLACE FUNCTION app.line_coupon_audience(p promotions)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select cu.id from public.customers cu
   where cu.tenant_id = p.tenant_id and cu.line_user_id is not null and cu.marketing_consent_at is not null
     and app.tier_ok(p.tenant_id, cu.id, p.min_tier_id)
     and not exists (select 1 from public.promotion_codes c
                      where c.promotion_id = p.id and c.customer_id = cu.id and c.uses = 0 and c.revoked_at is null and (c.expires_at is null or c.expires_at > now()))
     and (p.per_customer_limit is null or p.per_customer_limit >
          (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id and r.customer_id = cu.id))
$$;

CREATE OR REPLACE FUNCTION app.coupons_of(p_customer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'promotion', x.name, 'kind', x.kind, 'value', x.value,
                                               'maxDiscount', x.max_discount, 'minSubtotal', x.min_subtotal, 'endsAt', x.ends_at)
                            order by x.claim desc, x.ends_at nulls last, x.at), '[]'::jsonb)
    from (
      select c.code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, least(p.ends_at, c.expires_at) as ends_at, c.created_at as at, false as claim
        from public.promotion_codes c join public.promotions p on p.id = c.promotion_id
       where c.customer_id = p_customer and p.active and (p.ends_at is null or p.ends_at > now())
         and c.revoked_at is null and (c.expires_at is null or c.expires_at > now()) and (c.max_uses is null or c.uses < c.max_uses)
      union all
      select c.code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, p.ends_at, s.created_at, false
        from public.member_saved_codes s join public.promotion_codes c on c.id = s.code_id and c.customer_id is null
        join public.promotions p on p.id = c.promotion_id and p.active and (p.ends_at is null or p.ends_at > now())
       where s.customer_id = p_customer and app.promo_used_up(p, c) is null
         and (p.per_customer_limit is null
              or (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id and r.customer_id = p_customer) < p.per_customer_limit)
      union all
      select r.referral_code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, p.ends_at, rc.created_at, true
        from public.referral_claims rc
        join public.customers r on r.id = rc.referrer_id and r.referral_code is not null
        join public.referral_programs g on g.tenant_id = rc.tenant_id
        join public.promotions p on p.id = g.friend_promotion_id and p.active and (p.ends_at is null or p.ends_at > now())
       where rc.friend_id = p_customer
         and app.referral_problem(rc.tenant_id, rc.referrer_id, rc.friend_id, null) is null
    ) x
$$;

CREATE OR REPLACE FUNCTION public.line_member_home(p_tenant uuid, p_line_user_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  c public.customers;
begin
  select * into c from public.customers
   where tenant_id = p_tenant and line_user_id = p_line_user_id and privacy_consented_at is not null;
  if not found then return null; end if;
  perform app.give_birthday_coupon(c);
  return jsonb_build_object(
    'name', c.display_name, 'points', c.points, 'hasPhone', c.phone is not null,
    'marketing', c.marketing_consent_at is not null,
    'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email)
                  from public.customer_profiles f where f.customer_id = c.id),
    'referralCode', case when exists (select 1 from public.referral_programs where tenant_id = p_tenant and enabled)
                         then app.referral_code_of(c.id) end,
    'coupons', app.coupons_of(c.id));
end $$;

CREATE OR REPLACE FUNCTION app.member_area(p_tenant uuid, p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  return jsonb_build_object(
    'tier', app.tier_card(p_tenant, p_customer),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'points', l.delta, 'kind', l.kind,
                                 -- A staff member's note on an adjustment is for the shop, not shown here.
                                 'note', case when l.kind <> 'adjust' then l.note end) order by l.created_at desc)
        from (select * from public.points_ledger where customer_id = p_customer order by created_at desc limit 30) l), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'minTier', (select t.name from public.member_tiers t where t.id = p.min_tier_id), 'locked', not app.tier_ok(p_tenant, p_customer, p.min_tier_id), 
                                 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'points', r.points, 'left', r.stock, 'imagePath', p.image_path) order by r.points, p.name)
        from public.rewards r join public.promotions p on p.id = r.promotion_id
       where r.tenant_id = p_tenant and r.active and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'minTier', (select t.name from public.member_tiers t where t.id = p.min_tier_id), 'locked', not app.tier_ok(p_tenant, p_customer, p.min_tier_id), 
                                 -- The code only for those who may use it.
                                 'code', case when app.tier_ok(p_tenant, p_customer, p.min_tier_id) then x.code end, 'promotion', p.name, 'description', p.description, 'kind', p.kind,
                                 'value', p.value, 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'imagePath', p.image_path, 'saved', exists (select 1 from public.member_saved_codes s where s.customer_id = p_customer and s.code_id = x.id))
                                 order by p.ends_at nulls last, p.created_at desc)
        from public.promotions p
        join lateral (select k.id, k.code from public.promotion_codes k
                       where k.promotion_id = p.id and k.customer_id is null and app.promo_used_up(p, k) is null
                       order by k.created_at limit 1) x on true
       where p.tenant_id = p_tenant and p.show_to_members and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.title, 'body', x.body, 'at', x.created_at,
                                 'endsAt', x.ends_at, 'imagePath', m.image_path, 'price', m.price) order by x.created_at desc)
        from (select * from public.member_posts where tenant_id = p_tenant and active and (ends_at is null or ends_at > now())
               order by created_at desc limit 30) x
        left join public.menu_items m on m.id = x.menu_item_id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'branch', b.name, 'startsAt', r.starts_at, 'party', r.party) order by r.starts_at)
        from public.reservations r join public.branches b on b.id = r.branch_id
       where r.customer_id = p_customer and r.status = 'booked' and r.starts_at > now()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b join public.reservation_settings s on s.branch_id = b.id and s.enabled
       where b.tenant_id = p_tenant and b.active), '[]'::jsonb));
end $$;

CREATE OR REPLACE FUNCTION app.check_segment(p_tenant uuid, p_segment jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  k text;
  v text;
  ok boolean;
begin
  if p_segment is null then return; end if;
  if jsonb_typeof(p_segment) <> 'object' then raise exception 'กลุ่มที่เลือกไม่ถูกต้อง' using errcode = 'P0001'; end if;
  for k, v in select * from jsonb_each_text(p_segment) loop
    ok := case
      when k = 'birthMonth' then v ~ '^([1-9]|1[0-2])$'
      when k = 'gender' then v in ('female', 'male', 'other')
      when k in ('cameWithin', 'awayFor') then v ~ '^[1-9][0-9]{0,2}$'
      when k = 'tier' then exists (select 1 from public.member_tiers t where t.tenant_id = p_tenant and t.id::text = v)
      else false end;
    if ok is not true then
      raise exception 'กลุ่มที่เลือกไม่ถูกต้อง' using errcode = 'P0001';
    end if;
  end loop;
  -- Counting a group would tell its birthdays and genders: only for those who may see them.
  if p_segment ?| array['birthMonth', 'gender'] and p_tenant not in (select app.my_brand_tenant_ids('member.manage')) then
    raise exception 'ไม่มีสิทธิ์เลือกกลุ่มจากข้อมูลสมาชิก' using errcode = 'PT403';
  end if;
end $$;

CREATE OR REPLACE FUNCTION app.in_segment(p_tenant uuid, p_customer uuid, p_segment jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select p_segment is null or (
    (not p_segment ? 'tier' or (app.tier_of(p_tenant, p_customer)).id = (p_segment ->> 'tier')::uuid) and
    (not p_segment ?| array['birthMonth', 'gender'] or exists (
      select 1 from public.customer_profiles f
       where f.customer_id = p_customer and f.tenant_id = p_tenant
         and (not p_segment ? 'birthMonth' or extract(month from f.birthday) = (p_segment ->> 'birthMonth')::int)
         and (not p_segment ? 'gender' or f.gender = p_segment ->> 'gender')))
    and (not p_segment ? 'cameWithin' or app.came_since(p_tenant, p_customer, now() - make_interval(days => (p_segment ->> 'cameWithin')::int)))
    -- Someone who joined after that day has not been away that long.
    and (not p_segment ? 'awayFor' or (
      not app.came_since(p_tenant, p_customer, now() - make_interval(days => (p_segment ->> 'awayFor')::int))
      and exists (select 1 from public.customers c where c.id = p_customer and c.tenant_id = p_tenant
                    and c.first_seen_at < now() - make_interval(days => (p_segment ->> 'awayFor')::int)))))
$$;

CREATE OR REPLACE FUNCTION public.member_overview(p_tenant uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  with span as (select app.day_start('Asia/Bangkok') - make_interval(days => least(greatest(p_days, 1), 90) - 1) as since,
                       least(greatest(p_days, 1), 90) as days),
  m as (select c.* from public.customers c
         where c.tenant_id = p_tenant and (c.privacy_consented_at is not null or c.imported_from is not null))
  select jsonb_build_object(
    'days', (select days from span),
    'members', (select count(*) from m),
    'notMembers', (select count(*) from public.customers c where c.tenant_id = p_tenant) - (select count(*) from m),
    'joined', (select count(*) from m, span where m.first_seen_at >= span.since),
    'joinedBefore', (select count(*) from m, span where m.first_seen_at < span.since and m.first_seen_at >= span.since - make_interval(days => span.days)),
    'onLine', (select count(*) from m where line_user_id is not null),
    'marketing', (select count(*) from m where marketing_consent_at is not null),
    -- Members per level, lowest first; empty while the shop has no levels.
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'members', coalesce(n.members, 0)) order by t.min_spend)
                from public.member_tiers t
                left join (select x.tier_id, count(*) as members from m join app.tiers_of_members(p_tenant, null) x on x.customer_id = m.id group by x.tier_id) n on n.tier_id = t.id
               where t.tenant_id = p_tenant), '[]'::jsonb),
    -- Null for those who may not see birthdays.
    'birthdays', case when p_tenant in (select app.my_brand_tenant_ids('member.manage')) then (
      select count(*) from m join public.customer_profiles f on f.customer_id = m.id
       where extract(month from f.birthday) = extract(month from now() at time zone 'Asia/Bangkok')) end)
$$;

CREATE OR REPLACE FUNCTION public.export_member(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  c public.customers := app.member_for_request(p_customer);
  v jsonb;
begin
  v := jsonb_build_object(
    'exportedAt', now(),
    'shop', (select jsonb_build_object('name', t.name, 'legalName', t.legal_name) from public.tenants t where t.id = c.tenant_id),
    'member', jsonb_build_object(
      'id', c.id, 'name', c.display_name, 'phone', c.phone,
      'lineLinked', c.line_user_id is not null, 'pictureUrl', c.picture_url,
      'points', c.points, 'tier', (app.tier_of(c.tenant_id, c.id)).name, 'firstSeenAt', c.first_seen_at, 'lastSeenAt', c.last_seen_at,
      'importedFrom', c.imported_from,
      'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email, 'updatedAt', f.updated_at)
                    from public.customer_profiles f where f.customer_id = c.id)),
    'consent', jsonb_build_object(
      'privacyNoticeVersion', c.privacy_notice_version, 'privacyConsentedAt', c.privacy_consented_at,
      'marketingConsentAt', c.marketing_consent_at),
    'pointsLedger', coalesce((
      select jsonb_agg(jsonb_build_object('at', l.created_at, 'kind', l.kind, 'points', l.delta,
                                          'note', l.note, 'billId', l.bill_id) order by l.created_at)
        from public.points_ledger l where l.customer_id = c.id), '[]'::jsonb),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'branch', br.name, 'status', b.status,
                                          'openedAt', b.opened_at, 'closedAt', b.closed_at, 'total', b.total,
                                          'pointsRedeemed', b.points_redeemed, 'pointsEarned', b.points_earned)
                       order by b.opened_at)
        from public.bills b join public.branches br on br.id = b.branch_id
       where b.customer_id = c.id and b.tenant_id = c.tenant_id), '[]'::jsonb));
  v := v || jsonb_build_object(
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('at', r.created_at, 'reward', p.name, 'points', r.points) order by r.created_at)
        from public.reward_redemptions r join public.promotions p on p.id = r.promotion_id where r.customer_id = c.id), '[]'::jsonb),
    'savedCodes', coalesce((select jsonb_agg(jsonb_build_object('at', s.created_at, 'code', pc.code) order by s.created_at)
        from public.member_saved_codes s join public.promotion_codes pc on pc.id = s.code_id where s.customer_id = c.id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('startsAt', r.starts_at, 'party', r.party, 'status', r.status, 'name', r.name,
                                                              'phone', r.phone, 'note', r.note) order by r.starts_at)
        from public.reservations r where r.customer_id = c.id), '[]'::jsonb),
    'newsReceived', coalesce((select jsonb_agg(jsonb_build_object('at', s.sent_at, 'title', p.title) order by s.sent_at)
        from public.line_post_sends s join public.member_posts p on p.id = s.post_id where s.customer_id = c.id and s.status = 'sent'), '[]'::jsonb));
  perform app.log_member_request(c, 'member_export',
    jsonb_build_object('bills', jsonb_array_length(v -> 'bills'), 'ledgerRows', jsonb_array_length(v -> 'pointsLedger')));
  return v;
end $$;


-- A second version would make calls ambiguous.
drop function public.list_members;
CREATE OR REPLACE FUNCTION public.list_members(p_tenant uuid, p_search text DEFAULT NULL::text, p_birth_month integer DEFAULT NULL::integer, p_gender text DEFAULT NULL::text, p_marketing boolean DEFAULT NULL::boolean, p_tier uuid DEFAULT NULL::uuid, p_page integer DEFAULT 1, p_size integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  with q as (select replace(replace(replace(nullif(trim(p_search), ''), '\', '\\'), '%', '\%'), '_', '\_') as text,
                    nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits,
                    least(greatest(coalesce(p_size, 30), 1), 100) as size,
                    greatest(coalesce(p_page, 1), 1) as page),
  hit as (
    select c.*, f.birthday, f.gender, f.email
      from public.customers c
      left join public.customer_profiles f on f.customer_id = c.id
      cross join q
     where c.tenant_id = p_tenant
       and (q.text is null or c.display_name ilike '%' || q.text || '%'
            or (length(q.digits) >= 3 and c.phone like '%' || q.digits || '%'))
       and (p_birth_month is null or extract(month from f.birthday) = p_birth_month)
       and (p_gender is null or f.gender = p_gender)
       and (p_tier is null or c.id in (select x.customer_id from app.tiers_of_members(p_tenant, null) x where x.tier_id = p_tier))
       and (p_marketing is null or (c.marketing_consent_at is not null) = p_marketing)),
  shown as (select h.* from hit h order by h.last_seen_at desc, h.id
             limit (select size from q) offset (select (page - 1) * size from q))
  , level as (select * from app.tiers_of_members(p_tenant, (select array_agg(s.id) from shown s)))
  select jsonb_build_object(
    'total', (select count(*) from hit),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'displayName', s.display_name, 'pictureUrl', s.picture_url, 'viaLine', s.line_user_id is not null,
        'tier', (select l.name from level l where l.customer_id = s.id), 'phone', s.phone, 'points', s.points, 'firstSeenAt', s.first_seen_at, 'lastSeenAt', s.last_seen_at,
        'privacyConsentedAt', s.privacy_consented_at, 'marketingConsentAt', s.marketing_consent_at,
        'birthday', s.birthday, 'gender', s.gender, 'email', s.email) order by s.last_seen_at desc, s.id) from shown s), '[]'::jsonb))
$$;


revoke execute on function app.member_tier_rules(), app.member_spend(uuid, uuid[]), app.tier_at(uuid, numeric), app.tier_of(uuid, uuid), app.tier_ok(uuid, uuid, uuid),
  app.tier_only(uuid), app.tiers_of_members(uuid, uuid[]), app.tier_card(uuid, uuid), app.give_birthday_coupon(public.customers) from public, anon, authenticated;
grant execute on function app.tiers_of_members(uuid, uuid[]) to authenticated; -- checks member.read itself
revoke execute on function public.member_tier(uuid), public.list_members(uuid, text, int, text, boolean, uuid, int, int) from public, anon;
grant execute on function public.member_tier(uuid), public.list_members(uuid, text, int, text, boolean, uuid, int, int) to authenticated;
revoke execute on function public.line_menu_changes(uuid, uuid, int), public.line_menu_linked(uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.line_menu_changes(uuid, uuid, int), public.line_menu_linked(uuid, text, uuid[]) to service_role;

/** May the signed-in user manage this shop's promotions and LINE menus? Asked before the server uses the shop's token. */
create or replace function public.can_manage_promotions(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_tenant in (select app.my_brand_tenant_ids('promo.manage'))
$$;
revoke execute on function public.can_manage_promotions(uuid) from public, anon;
grant execute on function public.can_manage_promotions(uuid) to authenticated;
