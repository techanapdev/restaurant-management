-- Plans are configured by platform admins: name, prices, billing cycles, branch limit, features and
-- whether the price list shows them. Each shop keeps a copy of the terms it agreed to; a changed plan
-- reaches it with its next payment. An admin can also give one shop its own terms.

alter table public.plans
  add column published boolean not null default true,
  add column price_raised_at timestamptz,
  add column updated_at timestamptz not null default now(),
  add constraint plans_name_check check (char_length(name) between 1 and 40),
  add constraint plans_prices_check check (monthly_price > 0 and yearly_price > 0), -- null = that cycle is not offered
  add constraint plans_sellable_check check (not published or monthly_price is not null or yearly_price is not null);
create unique index plans_name_once on public.plans (lower(name));

-- Hidden plans (deals) are for our team and the shops on them.
drop policy "read catalogue" on public.plans;
create policy "read catalogue" on public.plans for select to authenticated
  using (published or (select app.is_platform_staff()) or exists (select 1 from public.tenants t where t.plan_key = plans.key));
revoke insert, update, delete, truncate on public.plans from anon, authenticated;

alter table public.subscription_payments
  add column cycle text not null default 'monthly' check (cycle in ('monthly', 'yearly'));

create table public.tenant_terms (
  tenant_id     uuid primary key references public.tenants (id) on delete cascade,
  -- The plan as it was when the shop joined, last paid, or was changed by an admin.
  plan_key      text not null references public.plans (key),
  branch_quota  int not null check (branch_quota > 0),
  monthly_price numeric(12, 2),
  yearly_price  numeric(12, 2),
  features      jsonb not null default '{}',
  cycle         text not null default 'monthly' check (cycle in ('monthly', 'yearly')),
  agreed_at     timestamptz not null default now(),
  -- This shop only, until an admin removes it. The branch limit is tenants.branch_quota_override.
  deal_monthly  numeric(12, 2) check (deal_monthly > 0),
  deal_yearly   numeric(12, 2) check (deal_yearly > 0),
  deal_features jsonb not null default '{}',
  deal_note     text check (char_length(deal_note) <= 300) -- ours; the shop never sees it
);
create index on public.tenant_terms (plan_key);
alter table public.tenant_terms enable row level security; -- no policies: read through the functions below
revoke all on public.tenant_terms from anon, authenticated;

-- Who changed prices and deals.
create table public.plan_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  by_user   uuid references auth.users (id) on delete set null,
  plan_key  text not null,
  tenant_id uuid references public.tenants (id) on delete cascade,
  before    jsonb,
  after     jsonb not null
);
create index on public.plan_log (tenant_id) where tenant_id is not null;
create index on public.plan_log (by_user) where by_user is not null;
alter table public.plan_log enable row level security;
revoke all on public.plan_log from anon, authenticated;

-- Features a plan may leave out, mirrored in packages/platform/src/billing/features.ts. Stored as
-- {"line": false}; a feature that is not mentioned is included, so a new one never disappears from old plans.
create function app.plan_features() returns text[] language sql immutable set search_path = '' as $$
  select array['online_booking', 'promotions', 'line', 'history'] $$;

create function app.clean_features(p jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) <> 'object'
     or exists (select 1 from jsonb_each(p) e where e.key <> all (app.plan_features()) or jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'ฟีเจอร์ของแพ็กเกจไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  return p;
end $$;

create function app.has_feature(p_tenant uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce((deal_features ->> p_feature)::boolean, (features ->> p_feature)::boolean)
                     from public.tenant_terms where tenant_id = p_tenant), true) $$;

-- The price of a shop's next payment (null = not offered). On its own plan a deal wins; a price raised
-- less than 7 days ago waits one more round, so nobody is charged more without a week's notice.
create function app.plan_price(p_tenant uuid, p_plan text, p_cycle text, p_deal boolean default true) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when tt.tenant_id is null then x.now
              when p_deal and x.deal is not null then x.deal
              when x.now is null then x.agreed
              when x.agreed < x.now and p.price_raised_at > now() - interval '7 days' then x.agreed
              else x.now end
    from public.plans p
    left join public.tenant_terms tt on tt.tenant_id = p_tenant and tt.plan_key = p.key
    cross join lateral (select case p_cycle when 'yearly' then p.yearly_price when 'monthly' then p.monthly_price end as now,
                               case p_cycle when 'yearly' then tt.yearly_price when 'monthly' then tt.monthly_price end as agreed,
                               case p_cycle when 'yearly' then tt.deal_yearly when 'monthly' then tt.deal_monthly end as deal) x
   where p.key = p_plan $$;

-- Copy the plan's terms to a shop. A deal belongs to the plan it was made for.
create function app.agree_terms(p_tenant uuid, p_plan text, p_cycle text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.tenant_terms as tt (tenant_id, plan_key, branch_quota, monthly_price, yearly_price, features, cycle)
  select p_tenant, p.key, p.branch_quota, app.plan_price(p_tenant, p.key, 'monthly', false), app.plan_price(p_tenant, p.key, 'yearly', false),
         p.features, coalesce(p_cycle, case when p.monthly_price is null and p.yearly_price is not null then 'yearly' else 'monthly' end)
    from public.plans p where p.key = p_plan
  on conflict (tenant_id) do update set
    plan_key = excluded.plan_key, branch_quota = excluded.branch_quota, monthly_price = excluded.monthly_price,
    yearly_price = excluded.yearly_price, features = excluded.features, agreed_at = now(),
    cycle = case when p_cycle is not null or tt.plan_key <> excluded.plan_key then excluded.cycle else tt.cycle end,
    deal_monthly = case when tt.plan_key = excluded.plan_key then tt.deal_monthly end,
    deal_yearly = case when tt.plan_key = excluded.plan_key then tt.deal_yearly end,
    deal_features = case when tt.plan_key = excluded.plan_key then tt.deal_features else '{}' end,
    deal_note = case when tt.plan_key = excluded.plan_key then tt.deal_note end;
end $$;

create function app.tenant_plan_set() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tenant_terms where tenant_id = new.id and plan_key = new.plan_key) then
    perform app.agree_terms(new.id, new.plan_key);
  end if;
  return null;
end $$;
create trigger tenants_plan_terms after insert or update of plan_key on public.tenants
  for each row execute function app.tenant_plan_set();
select app.agree_terms(id, plan_key) from public.tenants; -- everyone keeps what they have today

-- A partner sells what is on the price list; our own team may also use a hidden plan (a deal).
CREATE OR REPLACE FUNCTION public.create_tenant(p_name text, p_slug text, p_plan_key text, p_owner_email text, p_business_type business_type DEFAULT 'other'::business_type, p_first_branch_name text DEFAULT 'สาขาหลัก'::text, p_partner_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_tenant uuid;
  v_branch uuid;
  v_token  uuid;
begin
  if p_partner_id is null and not app.is_platform_staff() then
    raise exception 'เฉพาะทีมงานหรือพาร์ตเนอร์สร้างร้านได้' using errcode = '42501';
  end if;
  if p_partner_id is not null and p_partner_id not in (select app.my_partner_ids()) then
    raise exception 'คุณไม่ได้อยู่ในพาร์ตเนอร์นี้' using errcode = '42501';
  end if;
  if p_partner_id is not null and not exists (select 1 from public.plans where key = p_plan_key and published) then
    raise exception 'แพ็กเกจนี้ไม่ได้เปิดขาย' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'ต้องใส่ชื่อร้าน';
  end if;
  if p_owner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'อีเมลเจ้าของร้านไม่ถูกต้อง';
  end if;

  insert into public.tenants (name, slug, plan_key, business_type, sold_by_partner_id, managed_by)
  values (trim(p_name), p_slug, p_plan_key, p_business_type, p_partner_id,
          case when p_partner_id is null then 'platform' else 'partner' end::public.tenant_manager)
  returning id into v_tenant;

  insert into public.branches (tenant_id, name, code)
  values (v_tenant, coalesce(nullif(trim(p_first_branch_name), ''), 'สาขาหลัก'), 'MAIN')
  returning id into v_branch;
  perform app.apply_shop_template(v_tenant, v_branch, p_business_type);

  insert into public.tenant_invitations (tenant_id, email, role_key, invited_by, setup_user_id, expires_at)
  values (v_tenant, lower(trim(p_owner_email)), 'owner', auth.uid(), auth.uid(), now() + interval '14 days')
  returning token into v_token;

  return jsonb_build_object('tenantId', v_tenant, 'invitationToken', v_token);
end $$;

CREATE OR REPLACE FUNCTION public.start_trial(p_name text, p_business_type business_type, p_plan_key text, p_first_branch_name text DEFAULT 'สาขาหลัก'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_user   uuid := auth.uid();
  v_tenant uuid;
  v_branch uuid;
  v_slug   text;
  v_name   text := trim(coalesce(p_name, ''));
begin
  if v_user is null then
    raise exception 'เข้าสู่ระบบก่อน' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = v_user and email_confirmed_at is not null) then
    raise exception 'ยืนยันอีเมลก่อน แล้วค่อยเปิดร้าน' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'ใส่ชื่อร้าน ไม่เกิน 80 ตัวอักษร' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.plans where key = p_plan_key and published) then
    raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001';
  end if;
  -- One open check per account at a time.
  perform pg_advisory_xact_lock(hashtextextended('start_trial:' || v_user::text, 0));
  if exists (select 1 from public.tenants where owner_user_id = v_user and self_signup) then
    raise exception 'บัญชีนี้เปิดร้านทดลองไปแล้ว ถ้าต้องการร้านเพิ่ม ติดต่อทีมงาน' using errcode = 'P0001';
  end if;

  loop
    v_slug := 'shop-' || substr(md5(gen_random_uuid()::text), 1, 10);
    exit when not exists (select 1 from public.tenants where slug = v_slug);
  end loop;

  insert into public.tenants (name, slug, plan_key, business_type, owner_user_id, status, managed_by, self_signup, trial_ends_at)
  values (v_name, v_slug, p_plan_key, p_business_type, v_user, 'trial', 'platform', true,
          now() + make_interval(days => app.trial_days()))
  returning id into v_tenant;   -- tenants_sync_owner gives the caller the owner role

  insert into public.branches (tenant_id, name, code)
  values (v_tenant, coalesce(nullif(trim(p_first_branch_name), ''), 'สาขาหลัก'), 'MAIN')
  returning id into v_branch;
  perform app.apply_shop_template(v_tenant, v_branch, p_business_type);

  insert into public.notifications (user_id, kind, title, body, link)
  select ps.user_id, 'trial_started', 'มีร้านสมัครทดลองใช้เอง', 'ร้านใหม่เปิดทดลองจากหน้าเว็บ', '/admin'
    from public.platform_staff ps
   where ps.active and ps.role = 'admin';

  return jsonb_build_object('tenantId', v_tenant, 'branchId', v_branch);
end $$;

-- A plan hidden since the page was loaded: keep the request, drop the plan.
CREATE OR REPLACE FUNCTION public.submit_sales_lead(p_shop_name text, p_contact_name text, p_phone text, p_branch_count integer, p_privacy_notice_version text, p_email text DEFAULT NULL::text, p_plan_key text DEFAULT NULL::text, p_message text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g');
  v_id    uuid;
begin
  if p_privacy_notice_version is null then
    raise exception 'ต้องยอมรับการเก็บข้อมูลเพื่อติดต่อกลับก่อนส่ง' using errcode = 'P0001';
  end if;

  if p_plan_key is not null and not exists (select 1 from public.plans where key = p_plan_key) then
    raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001';
  end if;

  select id into v_id from public.sales_leads
   where phone = v_phone and created_at > now() - interval '1 day'
   order by created_at desc limit 1;
  if found then
    return v_id;
  end if;

  insert into public.sales_leads (shop_name, contact_name, phone, email, branch_count, plan_key, message, privacy_notice_version)
  values (trim(p_shop_name), trim(p_contact_name), v_phone, nullif(lower(trim(p_email)), ''), p_branch_count,
          (select key from public.plans where key = p_plan_key and published), nullif(trim(p_message), ''), p_privacy_notice_version)
  returning id into v_id;

  -- Tell the platform admins in-app; no personal data in the notification itself.
  insert into public.notifications (user_id, kind, title, body, link)
  select ps.user_id, 'sales_lead', 'มีร้านขอให้ติดต่อกลับ', 'ร้านใหม่กรอกฟอร์มจากหน้าเว็บ', '/admin/leads'
    from public.platform_staff ps
   where ps.active and ps.role = 'admin';

  return v_id;
end $$;

CREATE OR REPLACE FUNCTION app.enforce_branch_quota()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_quota int;
  v_count int;
begin
  if not new.active then
    return new;
  end if;
  select quota into v_quota from app.branch_quota_of(new.tenant_id);
  select count(*) into v_count
    from public.branches b
   where b.tenant_id = new.tenant_id and b.active and b.id <> new.id;
  if v_count >= v_quota then
    raise exception 'branch quota reached (% of %)', v_count, v_quota
      using errcode = 'P0001', hint = 'upgrade the plan to add branches';
  end if;
  return new;
end $$;

CREATE OR REPLACE FUNCTION app.branch_quota_of(p_tenant uuid)
 RETURNS TABLE(quota integer, used integer, plan_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select coalesce(t.branch_quota_override, tt.branch_quota, p.branch_quota),
         (select count(*)::int from public.branches b where b.tenant_id = t.id and b.active),
         p.name
    from public.tenants t join public.plans p on p.key = t.plan_key
    left join public.tenant_terms tt on tt.tenant_id = t.id
   where t.id = p_tenant
$$;

-- For brand_overview, which runs with the caller's rights: their own shop's limit, else null.
create function app.my_branch_limit(p_tenant uuid) returns int
language sql stable security definer set search_path = '' as $$
  select q.quota from app.branch_quota_of(p_tenant) q
   where p_tenant in (select app.my_tenant_ids('tenant.read')) or app.is_platform_staff() $$;
revoke execute on function app.my_branch_limit(uuid) from public, anon;
grant execute on function app.my_branch_limit(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.brand_overview(p_tenant uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  with params as (select greatest(least(p_days, 90), 1) as days),
  br as (
    select b.id, b.name, b.code, b.active, b.timezone, app.day_start(b.timezone) as today,
           app.day_start(b.timezone) - make_interval(days => p.days - 1) as since,
           app.day_start(b.timezone) - make_interval(days => 2 * p.days - 1) as prev_since
      from public.branches b, params p
     where b.tenant_id = p_tenant and app.can_at(p_tenant, b.id, 'report.read')
  ),
  paid as (
    select bl.total, bl.closed_at, br.id as branch_id, br.since, br.prev_since,
           (bl.closed_at at time zone br.timezone)::date as local_day, 1 as bill
      from public.bills bl join br on br.id = bl.branch_id
     where bl.status = 'paid' and bl.closed_at >= br.prev_since
    union all  -- credit notes come off the day they were issued
    select -n.total, n.issued_at, br.id, br.since, br.prev_since, (n.issued_at at time zone br.timezone)::date, 0
      from public.credit_notes n join br on br.id = n.branch_id
     where n.issued_at >= br.prev_since
  ),
  days as (
    select generate_series(
             (select (min(since) at time zone min(timezone))::date from br),
             (select (max(today) at time zone max(timezone))::date from br),
             interval '1 day')::date as day
  )
  select jsonb_build_object(
    'days', (select days from params),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', br.id, 'name', br.name, 'code', br.code, 'active', br.active,
               'sales_today', (select coalesce(sum(total), 0) from paid where branch_id = br.id and closed_at >= br.today),
               'sales_period', (select coalesce(sum(total), 0) from paid where branch_id = br.id and closed_at >= br.since),
               'bills_period', (select coalesce(sum(bill), 0) from paid where branch_id = br.id and closed_at >= br.since)
             ) order by br.name)
        from br
    ), '[]'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', d.day, 'sales', coalesce(s.sales, 0), 'bills', coalesce(s.bills, 0)
             ) order by d.day)
        from days d
        left join (select local_day, sum(total) as sales, sum(bill) as bills
                     from paid where closed_at >= since group by local_day) s on s.local_day = d.day
    ), '[]'),
    'previous_sales', (select coalesce(sum(total), 0) from paid where closed_at < since),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select x.method, sum(x.amount) as amount
                from (select pm.method, pm.amount
                        from public.payments pm join br on br.id = pm.branch_id
                       where pm.status = 'confirmed' and pm.created_at >= br.since
                         and not exists (select 1 from public.bills v where v.id = pm.bill_id and v.status = 'voided')
                      union all
                      select n.refund_method, -n.total from public.credit_notes n join br on br.id = n.branch_id
                       where n.issued_at >= br.since) x
               group by x.method having sum(x.amount) > 0) t
    ), '[]'),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'sales', sales) order by qty desc, name)
        from (select coalesce(mi.name, g.name) as name, g.qty, g.sales
                from (select oi.menu_item_id, min(oi.name) as name, sum(oi.qty)::int as qty,
                             sum(oi.qty * oi.unit_price) as sales
                        from public.order_items oi
                        join br on br.id = oi.branch_id
                       where oi.status <> 'voided' and oi.created_at >= br.since
                       group by oi.menu_item_id, case when oi.menu_item_id is null then oi.name end) g
                left join public.menu_items mi on mi.id = g.menu_item_id
               order by 2 desc, 1 limit 10) t
    ), '[]'),
    'quota', (select jsonb_build_object(
                'used', (select count(*) from public.branches where tenant_id = t.id and active),
                'limit', app.my_branch_limit(t.id),
                'plan', p.name)
                from public.tenants t join public.plans p on p.key = t.plan_key where t.id = p_tenant)
  )
$$;

drop function public.start_subscription_payment(uuid, text, text);
CREATE OR REPLACE FUNCTION public.start_subscription_payment(p_tenant uuid, p_plan text, p_method text, p_cycle text DEFAULT 'monthly'::text, p_expected numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  t   public.tenants;
  p   public.plans;
  pay public.subscription_payments;
  v_price numeric;
begin
  select * into t from public.tenants
   where id = p_tenant and id in (select app.my_brand_tenant_ids('tenant.update')) for update;
  if not found then raise exception 'ไม่พบร้าน' using errcode = 'PT404'; end if;
  if t.status not in ('trial', 'active') then
    raise exception 'ร้านนี้ถูกระงับ ติดต่อทีมงาน' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('promptpay', 'card') then
    raise exception 'เลือกวิธีชำระ' using errcode = 'P0001';
  end if;
  if p_cycle is null or p_cycle not in ('monthly', 'yearly') then
    raise exception 'เลือกรอบชำระ' using errcode = 'P0001';
  end if;
  -- Hidden plans stay payable for the shops on them.
  select * into p from public.plans where key = p_plan and (published or key = t.plan_key);
  v_price := app.plan_price(t.id, p.key, p_cycle);
  if p.key is null or v_price is null then raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001'; end if;
  if p_expected <> v_price then -- the page showed an older price
    raise exception 'ราคาเปลี่ยนแล้ว โหลดหน้านี้ใหม่เพื่อดูราคาล่าสุด' using errcode = 'PT409';
  end if;
  if t.status = 'active' and t.plan_key <> p.key then
    raise exception 'เปลี่ยนแพ็กเกจระหว่างใช้งาน ติดต่อทีมงาน' using errcode = 'P0001';
  end if;
  -- A renewal is never refused for branches the shop already has.
  if t.plan_key <> p.key and (select count(*) from public.branches where tenant_id = t.id and active) > coalesce(t.branch_quota_override, p.branch_quota) then
    raise exception 'ร้านมีสาขามากกว่าที่แพ็กเกจนี้รองรับ' using errcode = 'P0001';
  end if;
  if (select count(*) from public.subscription_payments
       where tenant_id = t.id and not automatic and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'ลองชำระหลายครั้งเกินไป รอสักครู่แล้วลองใหม่' using errcode = 'P0001';
  end if;
  insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, method, created_by)
  values (t.id, p.key, p_cycle, v_price, p_method, auth.uid()) returning * into pay;
  return jsonb_build_object('id', pay.id, 'tenantId', t.id, 'amount', pay.amount, 'planName', p.name, 'cycle', p_cycle);
end $$;

CREATE OR REPLACE FUNCTION public.settle_subscription_payment(p_payment uuid, p_charge text, p_status text, p_amount numeric, p_failure text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  pay     public.subscription_payments;
  t       public.tenants;
  v_start timestamptz;
  v_end   timestamptz;
begin
  if p_status is null or p_status not in ('successful', 'failed', 'expired') then
    raise exception 'unknown payment status' using errcode = '22023';
  end if;
  select * into t from public.tenants
   where id = (select tenant_id from public.subscription_payments where id = p_payment) for update;
  select * into pay from public.subscription_payments where id = p_payment for update;
  if not found then raise exception 'payment not found' using errcode = 'PT404'; end if;
  if pay.status <> 'pending' then return pay.status; end if;
  if pay.charge_id is distinct from p_charge then
    raise exception 'charge does not belong to this payment' using errcode = '22023';
  end if;

  if p_status <> 'successful' then
    update public.subscription_payments set status = p_status, failure_code = left(p_failure, 60), settled_at = now() where id = pay.id;
    if pay.automatic then
      perform app.notify_owners(t.id, 'subscription_failed', 'ตัดบัตรค่าแพ็กเกจไม่สำเร็จ',
        'ระบบจะลองใหม่วันถัดไป หรือชำระเองได้ที่หน้าแพ็กเกจ', '/t/' || t.id || '/plan');
    end if;
    return p_status;
  end if;

  if p_charge is null or p_amount is distinct from pay.amount then
    raise exception 'paid amount does not match' using errcode = '22023';
  end if;
  v_start := case when t.paid_until + app.payment_grace() > now() then t.paid_until
                  else greatest(now(), coalesce(t.trial_ends_at, now())) end;
  v_end := v_start + case pay.cycle when 'yearly' then interval '1 year' else interval '1 month' end;
  update public.subscription_payments
     set status = 'successful', settled_at = now(), period_start = v_start, period_end = v_end
   where id = pay.id;
  -- The new period runs on today's terms of the plan.
  perform app.agree_terms(t.id, pay.plan_key, pay.cycle);
  update public.tenants
     set paid_until = v_end, plan_key = pay.plan_key,
         status = case when status = 'trial' then 'active'::public.tenant_status else status end
   where id = t.id;
  perform app.notify_owners(t.id, 'subscription_paid', 'ชำระค่าแพ็กเกจแล้ว',
    'ใช้งานได้ถึง ' || to_char(v_end at time zone 'Asia/Bangkok', 'DD/MM/YYYY'), '/t/' || t.id || '/plan');
  return 'successful';
end $$;

CREATE OR REPLACE FUNCTION public.due_subscription_renewals(p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  due jsonb;
begin
  with shops as (
    select t.id, t.plan_key, tt.cycle, app.plan_price(t.id, t.plan_key, tt.cycle) as price, pl.name, c.customer_id
      from public.tenants t
      join public.subscription_cards c on c.tenant_id = t.id and c.auto_renew
      join public.plans pl on pl.key = t.plan_key
      join public.tenant_terms tt on tt.tenant_id = t.id
     where app.plan_price(t.id, t.plan_key, tt.cycle) > 0 and t.status = 'active' and t.managed_by = 'platform' and t.paid_until < now() + interval '1 day'
       and not exists (select 1 from public.subscription_payments p
                        where p.tenant_id = t.id and (p.status = 'pending' and p.method = 'card'
                           or p.automatic and p.created_at > now() - interval '20 hours'))
       and (select count(*) from public.subscription_payments p
             where p.tenant_id = t.id and p.automatic and p.status <> 'successful'
               and p.created_at > t.paid_until - interval '2 days') < 4
     order by t.paid_until limit least(greatest(coalesce(p_limit, 50), 1), 200)
       for update of t skip locked),
  made as (
    insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, method, automatic)
    select id, plan_key, cycle, price, 'card', true from shops returning id, tenant_id, amount)
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tenantId', m.tenant_id, 'amount', m.amount,
                                               'planName', s.name, 'cycle', s.cycle, 'customerId', s.customer_id)), '[]'::jsonb)
    into due from made m join shops s on s.id = m.tenant_id;
  return due;
end $$;

-- What each shop really pays: its deal, and a yearly payment once a year.
CREATE OR REPLACE FUNCTION public.platform_finance()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_month timestamp := date_trunc('month', now() at time zone 'Asia/Bangkok');
  r jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  with shops as (
    select s0.*, case when yearly then round(price / 12, 2) else price end as per_month from (
    select t.id, t.name, pl.name as plan, pl.branch_quota, coalesce(app.plan_price(t.id, t.plan_key, tt.cycle), 0) as price,
           tt.cycle = 'yearly' as yearly, t.paid_until, t.trial_ends_at,
           coalesce(c.auto_renew, false) as auto,
           case when t.managed_by = 'partner' then 'partner'
                when t.status in ('suspended', 'closed') then 'stopped'
                when t.paid_until > now() then 'paying'
                when t.paid_until + app.payment_grace() > now() then 'grace'
                when t.paid_until is not null then 'lapsed'
                when t.status = 'trial' and t.trial_ends_at > now() then 'trial'
                when t.status = 'trial' and t.trial_ends_at <= now() then 'trial_ended'
                else 'unbilled' end as state
      from public.tenants t join public.plans pl on pl.key = t.plan_key
      join public.tenant_terms tt on tt.tenant_id = t.id
      left join public.subscription_cards c on c.tenant_id = t.id) s0),
  due as ( -- the next payment of each shop; a late one is expected now
    select s.*, greatest(case when s.state = 'trial' then s.trial_ends_at else s.paid_until end, now()) as due_at
      from shops s where s.state in ('paying', 'grace', 'trial')),
  paid as (
    select p.amount, p.settled_at, date_trunc('month', p.settled_at at time zone 'Asia/Bangkok') as month, t.sold_by_partner_id
      from public.subscription_payments p join public.tenants t on t.id = p.tenant_id where p.status = 'successful')
  select jsonb_build_object(
    'now', now(),
    'states', coalesce((select jsonb_object_agg(state, jsonb_build_object('shops', n, 'monthly', m))
                 from (select state, count(*) n, sum(per_month) m from shops group by state) x), '{}'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('plan', plan, 'shops', n, 'monthly', m) order by branch_quota)
                from (select plan, branch_quota, count(*) n, sum(per_month) m from shops where state in ('paying', 'grace') group by 1, 2) x), '[]'),
    'received', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'),
                         'amount', (select coalesce(sum(amount), 0) from paid where month = g)) order by g)
                   from generate_series(v_month - interval '5 months', v_month, interval '1 month') g),
    -- First payments by month from now; each shop then pays every month or year (see cashForecast).
    'firstDue', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'yearly', yearly, 'auto', a, 'manual', b, 'trial', c) order by m, yearly)
                   from (select to_char(due_at at time zone 'Asia/Bangkok', 'YYYY-MM') m, yearly,
                                coalesce(sum(price) filter (where state <> 'trial' and auto), 0) a,
                                coalesce(sum(price) filter (where state <> 'trial' and not auto), 0) b,
                                coalesce(sum(price) filter (where state = 'trial'), 0) c from due group by 1, 2) x), '[]'),
    'windows', (select jsonb_agg(jsonb_build_object('days', d,
                         'shops', (select count(*) from due where state <> 'trial' and due_at < now() + make_interval(days => d)),
                         'amount', (select coalesce(sum(price), 0) from due where state <> 'trial' and due_at < now() + make_interval(days => d))) order by d)
                  from unnest(array[30, 60, 90]) d),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'plan', plan, 'amount', price, 'dueAt', due_at,
                                             'auto', auto, 'trial', state = 'trial') order by due_at, name)
                   from (select * from due where state in ('paying', 'trial') and due_at < now() + interval '90 days' order by due_at, name limit 20) x), '[]'),
    'late', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'plan', plan, 'amount', price, 'state', state, 'since', since) order by since)
               from (select s.*, coalesce(paid_until, trial_ends_at) as since from shops s
                      where state in ('grace', 'lapsed', 'trial_ended') order by since limit 20) x), '[]'),
    'lapsed30', (select count(*) from shops where state = 'lapsed' and paid_until + app.payment_grace() > now() - interval '30 days'),
    'partners', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'rate', commission_rate, 'shops', n, 'billedByThem', b,
                                             'earnedMonth', round(m * commission_rate, 2), 'earnedTotal', round(a * commission_rate, 2)) order by name)
                   from (select p.id, p.name, p.commission_rate,
                                (select count(*) from public.tenants t where t.sold_by_partner_id = p.id) n,
                                (select count(*) from public.tenants t where t.sold_by_partner_id = p.id and t.managed_by = 'partner') b,
                                (select coalesce(sum(amount), 0) from paid where sold_by_partner_id = p.id and month = v_month) m,
                                (select coalesce(sum(amount), 0) from paid where sold_by_partner_id = p.id) a
                           from public.partners p where p.active) x), '[]'))
    into r;
  return r;
end $$;

CREATE OR REPLACE FUNCTION public.platform_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tenants_by_status', (select coalesce(jsonb_object_agg(status, n), '{}')
                            from (select status, count(*) n from public.tenants group by status) s),
    'tenants_by_plan', (select coalesce(jsonb_object_agg(name, n), '{}')
                          from (select p.name, count(*) n from public.tenants t join public.plans p on p.key = t.plan_key group by p.name) s),
    'partner_managed', (select count(*) from public.tenants where managed_by = 'partner'),
    'branches_active', (select count(*) from public.branches where active),
    'new_tenants_30d', (select count(*) from public.tenants where created_at >= now() - interval '30 days'),
    'orders_24h', (select count(*) from public.orders where created_at >= now() - interval '24 hours'),
    'active_support_grants', (select count(*) from public.support_grants
                               where revoked_at is null and expires_at > now()),
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'slug', t.slug, 'status', t.status, 'plan', (select p.name from public.plans p where p.key = t.plan_key), 'limit', (select q.quota from app.branch_quota_of(t.id) q),
               'managed_by', t.managed_by, 'self_signup', t.self_signup, 'via_partner', t.sold_by_partner_id is not null, 'created_at', t.created_at,
               'branches', (select count(*) from public.branches b where b.tenant_id = t.id and b.active),
               'orders_7d', (select count(*) from public.orders o
                              where o.tenant_id = t.id and o.created_at >= now() - interval '7 days'),
               'has_owner', t.owner_user_id is not null
             ) order by t.created_at desc)
        from public.tenants t
    ), '[]')
  );
end $$;

CREATE OR REPLACE FUNCTION public.request_detail(p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  l public.sales_leads;
begin
  select * into l from public.sales_leads where id = p_request;
  if not found or not app.can_handle_request(l.partner_id) then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'id', l.id, 'fromShop', l.tenant_id is not null, 'shopName', l.shop_name, 'contactName', l.contact_name, 'phone', l.phone,
    'email', l.email, 'branchCount', l.branch_count, 'planName', (select p.name from public.plans p where p.key = l.plan_key), 'topic', l.topic, 'message', l.message,
    'status', l.status, 'createdAt', l.created_at, 'updatedAt', l.updated_at,
    'partnerName', (select name from public.partners where id = l.partner_id),
    'assignee', (select coalesce(nullif(p.display_name, ''), 'ทีมงาน') from public.profiles p where p.user_id = l.assigned_to),
    'mine', l.assigned_to is not distinct from auth.uid(),
    'openedTenantId', l.opened_tenant_id,
    'openedTenantName', (select name from public.tenants where id = l.opened_tenant_id));
end $$;

-- What a plan's features open.
CREATE OR REPLACE FUNCTION app.reservation_settings(p_branch uuid)
 RETURNS reservation_settings
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare s public.reservation_settings;
begin
  select * into s from public.reservation_settings where branch_id = p_branch;
  if not found then
    s := row(p_branch, (select tenant_id from public.branches where id = p_branch), false, 30, 90,
             '11:00'::time, '20:00'::time, '{1,2,3,4,5,6,7}'::int[], 8, 60, 30, 15, null, now())::public.reservation_settings;
  end if;
  s.enabled := s.enabled and app.has_feature(s.tenant_id, 'online_booking');
  return s;
end $$;

CREATE OR REPLACE FUNCTION app.check_edit_history(p_tenant uuid, p_from date, p_to date)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('audit.read')) then
    raise exception 'ไม่มีสิทธิ์ดูประวัติการแก้ไขของร้านนี้' using errcode = 'PT403';
  end if;
  if not app.has_feature(p_tenant, 'history') then
    raise exception 'แพ็กเกจของร้านไม่มีประวัติการแก้ไข' using errcode = 'PT403';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 1 ปี' using errcode = 'P0001';
  end if;
end $$;

-- Off = nothing new can be set up; what customers already hold (coupons, points, bookings) still works.
create function app.require_feature() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_feature(new.tenant_id, tg_argv[0]) then
    raise exception 'แพ็กเกจของร้านไม่มี%', tg_argv[1] using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger promotions_in_plan before insert on public.promotions
  for each row when (new.active) execute function app.require_feature('promotions', 'โปรโมชันและคูปอง');
create trigger promotions_on_in_plan before update of active on public.promotions
  for each row when (new.active and not old.active) execute function app.require_feature('promotions', 'โปรโมชันและคูปอง');
create trigger booking_in_plan before insert on public.reservation_settings
  for each row when (new.enabled) execute function app.require_feature('online_booking', 'การจองโต๊ะออนไลน์');
create trigger booking_on_in_plan before update of enabled on public.reservation_settings
  for each row when (new.enabled and not old.enabled) execute function app.require_feature('online_booking', 'การจองโต๊ะออนไลน์');
create trigger line_in_plan before insert on public.line_settings
  for each row when (new.liff_id is not null) execute function app.require_feature('line', 'การเชื่อม LINE');
create trigger line_on_in_plan before update on public.line_settings
  for each row when (new.liff_id is not null and old.liff_id is distinct from new.liff_id
                     or new.message_secret_id is not null and old.message_secret_id is null
                     or new.bot_secret_id is not null and old.bot_secret_id is null)
  execute function app.require_feature('line', 'การเชื่อม LINE');

create function app.resolved_features(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(f, app.has_feature(p_tenant, f)) from unnest(app.plan_features()) f $$;

-- For anyone in the shop: which features its plan has.
create function public.shop_features(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or p_tenant not in (select app.my_tenant_ids('tenant.read')) then
    raise exception 'ไม่พบร้าน' using errcode = 'PT404';
  end if;
  return app.resolved_features(p_tenant);
end $$;

create function app.terms_view(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'planKey', p.key, 'planName', p.name, 'cycle', tt.cycle, 'agreedAt', tt.agreed_at,
    'special', tt.deal_monthly is not null or tt.deal_yearly is not null,
    'now', jsonb_build_object('branches', coalesce(t.branch_quota_override, tt.branch_quota),
             'monthly', coalesce(tt.deal_monthly, tt.monthly_price), 'yearly', coalesce(tt.deal_yearly, tt.yearly_price),
             'features', app.resolved_features(t.id)),
    'next', jsonb_build_object('branches', coalesce(t.branch_quota_override, p.branch_quota),
             'monthly', app.plan_price(t.id, p.key, 'monthly'), 'yearly', app.plan_price(t.id, p.key, 'yearly'),
             'features', (select jsonb_object_agg(f, coalesce((tt.deal_features ->> f)::boolean, (p.features ->> f)::boolean, true))
                            from unnest(app.plan_features()) f)))
    from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id join public.plans p on p.key = t.plan_key
   where t.id = p_tenant $$;

-- For the owner: the terms now, and from the next payment on.
create function public.shop_terms(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('tenant.update')) then
    raise exception 'ไม่พบร้าน' using errcode = 'PT404';
  end if;
  return app.terms_view(p_tenant);
end $$;

create function public.admin_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'key', p.key, 'name', p.name, 'branches', p.branch_quota, 'monthly', p.monthly_price, 'yearly', p.yearly_price,
      'features', (select jsonb_object_agg(f, coalesce((p.features ->> f)::boolean, true)) from unnest(app.plan_features()) f),
      'published', p.published, 'updatedAt', p.updated_at,
      'shops', (select count(*) from public.tenants t where t.plan_key = p.key and t.status in ('trial', 'active')))
      order by p.published desc, p.branch_quota, p.monthly_price, p.key) from public.plans p), '[]');
end $$;

create function public.admin_shop_terms(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.assert_platform_admin();
  select app.terms_view(t.id) || jsonb_build_object(
      'id', t.id, 'name', t.name, 'status', t.status, 'managedBy', t.managed_by, 'paidUntil', t.paid_until, 'trialEndsAt', t.trial_ends_at,
      'branchesUsed', (select count(*) from public.branches b where b.tenant_id = t.id and b.active),
      'deal', jsonb_build_object('branches', t.branch_quota_override, 'monthly', tt.deal_monthly, 'yearly', tt.deal_yearly,
                                 'features', tt.deal_features, 'note', tt.deal_note))
    into r from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id where t.id = p_tenant;
  if r is null then raise exception 'ไม่พบร้าน' using errcode = 'PT404'; end if;
  return r;
end $$;

-- Create (no key) or edit a plan. Shops on it keep their terms until they next pay; owners whose next
-- terms get worse are told now. Returns the key and how many shops were told.
create function public.save_plan(p_key text, p_name text, p_branches int, p_monthly numeric, p_yearly numeric, p_features jsonb, p_published boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o     public.plans;
  n     public.plans;
  s     record;
  told  int := 0;
  v_key text := p_key;
begin
  perform app.assert_platform_admin();
  if p_branches is null or p_branches not between 1 and 500 then
    raise exception 'จำนวนสาขาต้องอยู่ระหว่าง 1 ถึง 500' using errcode = 'P0001';
  end if;
  if p_published and p_monthly is null and p_yearly is null then
    raise exception 'ใส่ราคารายเดือนหรือรายปีก่อนเปิดขาย' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.plans where lower(name) = lower(trim(p_name)) and key is distinct from p_key) then
    raise exception 'มีแพ็กเกจชื่อนี้แล้ว' using errcode = 'P0001';
  end if;
  if p_key is null then
    v_key := 'plan_' || substr(md5(gen_random_uuid()::text), 1, 10);
    insert into public.plans (key, name, branch_quota, monthly_price, yearly_price, features, published)
    values (v_key, trim(p_name), p_branches, p_monthly, p_yearly, app.clean_features(p_features), p_published) returning * into n;
  else
    select * into o from public.plans where key = p_key for update;
    if not found then raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'PT404'; end if;
    update public.plans
       set name = trim(p_name), branch_quota = p_branches, monthly_price = p_monthly, yearly_price = p_yearly,
           features = app.clean_features(p_features), published = p_published, updated_at = now(),
           price_raised_at = case when p_monthly > o.monthly_price or p_yearly > o.yearly_price then now() else o.price_raised_at end
     where key = p_key returning * into n;
    for s in
      select t.id from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id
       where t.plan_key = n.key and t.status = 'active' and t.managed_by = 'platform'
         and (case tt.cycle when 'yearly' then tt.deal_yearly is null and n.yearly_price > o.yearly_price
                            else tt.deal_monthly is null and n.monthly_price > o.monthly_price end
              or t.branch_quota_override is null and n.branch_quota < o.branch_quota
              or exists (select 1 from unnest(app.plan_features()) f
                          where coalesce((o.features ->> f)::boolean, true) and not coalesce((n.features ->> f)::boolean, true)
                            and not tt.deal_features ? f))
    loop
      perform app.notify_owners(s.id, 'plan_changed', 'เงื่อนไขแพ็กเกจจะเปลี่ยนตั้งแต่รอบชำระถัดไป',
        'รอบที่จ่ายไว้แล้วใช้เงื่อนไขเดิม ดูรายละเอียดที่หน้าแพ็กเกจ', '/t/' || s.id || '/plan');
      told := told + 1;
    end loop;
  end if;
  insert into public.plan_log (by_user, plan_key, before, after) values (auth.uid(), n.key, case when p_key is not null then to_jsonb(o) end, to_jsonb(n));
  return jsonb_build_object('key', n.key, 'told', told);
end $$;

-- One shop's own terms. Branch limit and features count at once, prices from its next payment.
-- p_update brings the shop to the plan's current terms now; a different plan always does.
create function public.set_shop_terms(p_tenant uuid, p_plan text, p_cycle text, p_branches int, p_monthly numeric, p_yearly numeric,
                                      p_features jsonb, p_note text, p_update boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t      public.tenants;
  o      jsonb;
  v_used int;
  v_max  int;
begin
  perform app.assert_platform_admin();
  select * into t from public.tenants where id = p_tenant for update;
  if not found then raise exception 'ไม่พบร้าน' using errcode = 'PT404'; end if;
  if not exists (select 1 from public.plans where key = p_plan) then raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001'; end if;
  if p_cycle is null or p_cycle not in ('monthly', 'yearly') then raise exception 'เลือกรอบชำระ' using errcode = 'P0001'; end if;
  if p_branches not between 1 and 500 then raise exception 'จำนวนสาขาต้องอยู่ระหว่าง 1 ถึง 500' using errcode = 'P0001'; end if;
  -- A payment in progress carries the old plan and price.
  if exists (select 1 from public.subscription_payments where tenant_id = t.id and status = 'pending' and created_at > now() - interval '1 day') then
    raise exception 'ร้านนี้มีการชำระที่ยังไม่จบ ลองใหม่เมื่อรายการนั้นสำเร็จหรือหมดอายุ' using errcode = 'PT409';
  end if;
  select to_jsonb(tt) || jsonb_build_object('branch_quota_override', t.branch_quota_override) into o
    from public.tenant_terms tt where tenant_id = t.id;
  if p_update or t.plan_key <> p_plan then
    delete from public.tenant_terms where tenant_id = t.id; -- so an admin's change has no 7-day wait
    perform app.agree_terms(t.id, p_plan);
  end if;
  update public.tenants set plan_key = p_plan, branch_quota_override = p_branches where id = t.id;
  update public.tenant_terms
     set cycle = p_cycle, deal_monthly = p_monthly, deal_yearly = p_yearly, deal_features = app.clean_features(p_features),
         deal_note = nullif(trim(p_note), '')
   where tenant_id = t.id;
  if app.plan_price(t.id, p_plan, p_cycle) is null and exists (select 1 from public.plans where key = p_plan and coalesce(monthly_price, yearly_price) is not null) then
    raise exception 'แพ็กเกจนี้ไม่มีราคาสำหรับรอบชำระที่เลือก' using errcode = 'P0001';
  end if;
  select used, quota into v_used, v_max from app.branch_quota_of(t.id);
  if v_used > v_max then
    raise exception 'ร้านเปิดอยู่ % สาขา มากกว่าที่กำหนดให้ (%)', v_used, v_max using errcode = 'P0001';
  end if;
  insert into public.plan_log (by_user, plan_key, tenant_id, before, after)
  select auth.uid(), p_plan, t.id, o, to_jsonb(tt) || jsonb_build_object('branch_quota_override', p_branches)
    from public.tenant_terms tt where tt.tenant_id = t.id;
end $$;

revoke execute on function app.plan_features(), app.clean_features(jsonb), app.has_feature(uuid, text), app.plan_price(uuid, text, text, boolean),
  app.agree_terms(uuid, text, text), app.tenant_plan_set(), app.require_feature(), app.resolved_features(uuid), app.terms_view(uuid)
  from public, anon, authenticated;
revoke execute on function public.shop_features(uuid), public.shop_terms(uuid), public.admin_plans(), public.admin_shop_terms(uuid),
  public.save_plan(text, text, int, numeric, numeric, jsonb, boolean),
  public.set_shop_terms(uuid, text, text, int, numeric, numeric, jsonb, text, boolean),
  public.start_subscription_payment(uuid, text, text, text, numeric) from public, anon;
grant execute on function public.shop_features(uuid), public.shop_terms(uuid), public.admin_plans(), public.admin_shop_terms(uuid),
  public.save_plan(text, text, int, numeric, numeric, jsonb, boolean),
  public.set_shop_terms(uuid, text, text, int, numeric, numeric, jsonb, text, boolean),
  public.start_subscription_payment(uuid, text, text, text, numeric) to authenticated;
