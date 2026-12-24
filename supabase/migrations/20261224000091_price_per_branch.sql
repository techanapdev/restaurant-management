-- Plans priced per branch: 590 and 990 baht a branch, 790 from five branches on.
-- A plan's price is then for one branch, and what a shop pays is that times its open branches
-- (at least the plan's minimum), counted when it pays. A price agreed with one shop stays a total.

alter table public.plans
  add column per_branch boolean not null default false,
  add column min_branches integer not null default 1,
  add constraint plans_min_branches_check check (min_branches between 1 and branch_quota);
alter table public.tenant_terms
  add column per_branch boolean not null default false,
  add column min_branches integer not null default 1;
-- How many branches a payment was for.
alter table public.subscription_payments add column branches integer check (branches > 0);

-- Branches a shop pays for on a plan: 1 where the price is for the whole shop.
create function app.billed_branches(p_tenant uuid, p_plan text) returns integer
language sql stable security definer set search_path = '' as $$
  select case when p.per_branch
              then greatest(p.min_branches, (select count(*)::int from public.branches b where b.tenant_id = p_tenant and b.active))
              else 1 end
    from public.plans p where p.key = p_plan $$;

-- The plan's price at the next payment, as listed: a raise waits a week for a shop that agreed to less.
create function app.plan_unit_price(p_tenant uuid, p_plan text, p_cycle text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when x.now is null then x.agreed
              when x.agreed < x.now and p.price_raised_at > now() - interval '7 days' then x.agreed
              else x.now end
    from public.plans p
    -- Agreed prices count only while they mean the same thing (a branch, or the shop).
    left join public.tenant_terms tt on tt.tenant_id = p_tenant and tt.plan_key = p.key and tt.per_branch = p.per_branch
    cross join lateral (select case p_cycle when 'yearly' then p.yearly_price when 'monthly' then p.monthly_price end as now,
                               case p_cycle when 'yearly' then tt.yearly_price when 'monthly' then tt.monthly_price end as agreed) x
   where p.key = p_plan $$;

-- What the shop pays next: its own deal, or the plan's price for its branches.
drop function app.plan_price(uuid, text, text, boolean);
create function app.plan_price(p_tenant uuid, p_plan text, p_cycle text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select case p_cycle when 'yearly' then tt.deal_yearly when 'monthly' then tt.deal_monthly end
                     from public.tenant_terms tt where tt.tenant_id = p_tenant and tt.plan_key = p_plan),
                  app.plan_unit_price(p_tenant, p_plan, p_cycle) * app.billed_branches(p_tenant, p_plan)) $$;
revoke all on function app.billed_branches(uuid, text), app.plan_unit_price(uuid, text, text), app.plan_price(uuid, text, text) from public, anon, authenticated;

create or replace function app.agree_terms(p_tenant uuid, p_plan text, p_cycle text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.tenant_terms as tt (tenant_id, plan_key, branch_quota, monthly_price, yearly_price, features, cycle, per_branch, min_branches)
  select p_tenant, p.key, p.branch_quota, app.plan_unit_price(p_tenant, p.key, 'monthly'), app.plan_unit_price(p_tenant, p.key, 'yearly'),
         p.features, coalesce(p_cycle, case when p.monthly_price is null and p.yearly_price is not null then 'yearly' else 'monthly' end), p.per_branch, p.min_branches
    from public.plans p where p.key = p_plan
  on conflict (tenant_id) do update set
    plan_key = excluded.plan_key, branch_quota = excluded.branch_quota, monthly_price = excluded.monthly_price,
    yearly_price = excluded.yearly_price, features = excluded.features, agreed_at = now(),
    per_branch = excluded.per_branch, min_branches = excluded.min_branches,
    cycle = case when p_cycle is not null or tt.plan_key <> excluded.plan_key then excluded.cycle else tt.cycle end,
    deal_monthly = case when tt.plan_key = excluded.plan_key then tt.deal_monthly end,
    deal_yearly = case when tt.plan_key = excluded.plan_key then tt.deal_yearly end,
    deal_features = case when tt.plan_key = excluded.plan_key then tt.deal_features else '{}' end,
    deal_note = case when tt.plan_key = excluded.plan_key then tt.deal_note end;
end $function$;

-- `now` and `next` list the plan's price (a branch's, where `perBranch`), or the shop's own total;
-- `due` is what the next payment comes to.
create or replace function app.terms_view(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'planKey', p.key, 'planName', p.name, 'cycle', tt.cycle, 'agreedAt', tt.agreed_at, 'special', s.deal, 'openBranches', s.open,
    'due', jsonb_build_object('monthly', app.plan_price(t.id, p.key, 'monthly'), 'yearly', app.plan_price(t.id, p.key, 'yearly')),
    'now', jsonb_build_object('branches', coalesce(t.branch_quota_override, tt.branch_quota),
             'perBranch', tt.per_branch and not s.deal, 'minBranches', tt.min_branches,
             'monthly', case when s.deal then coalesce(tt.deal_monthly, tt.monthly_price * s.was) else tt.monthly_price end,
             'yearly', case when s.deal then coalesce(tt.deal_yearly, tt.yearly_price * s.was) else tt.yearly_price end,
             'features', app.resolved_features(t.id)),
    'next', jsonb_build_object('branches', coalesce(t.branch_quota_override, p.branch_quota),
             'perBranch', p.per_branch and not s.deal, 'minBranches', p.min_branches,
             'monthly', case when s.deal then app.plan_price(t.id, p.key, 'monthly') else app.plan_unit_price(t.id, p.key, 'monthly') end,
             'yearly', case when s.deal then app.plan_price(t.id, p.key, 'yearly') else app.plan_unit_price(t.id, p.key, 'yearly') end,
             'features', (select jsonb_object_agg(f, coalesce((tt.deal_features ->> f)::boolean, (p.features ->> f)::boolean, true))
                            from unnest(app.plan_features()) f)))
    from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id join public.plans p on p.key = t.plan_key
    cross join lateral (select tt.deal_monthly is not null or tt.deal_yearly is not null as deal, count(*)::int as open,
                               case when tt.per_branch then greatest(tt.min_branches, count(*)::int) else 1 end as was
                          from public.branches b where b.tenant_id = t.id and b.active) s
   where t.id = p_tenant $$;

create or replace function public.admin_plans()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform app.assert_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'key', p.key, 'name', p.name, 'branches', p.branch_quota, 'monthly', p.monthly_price, 'yearly', p.yearly_price,
      'perBranch', p.per_branch, 'minBranches', p.min_branches,
      'features', (select jsonb_object_agg(f, coalesce((p.features ->> f)::boolean, true)) from unnest(app.plan_features()) f),
      'published', p.published, 'updatedAt', p.updated_at,
      'shops', (select count(*) from public.tenants t where t.plan_key = p.key and t.status in ('trial', 'active')))
      order by p.published desc, p.min_branches, p.monthly_price, p.key) from public.plans p), '[]');
end $function$;

drop function public.save_plan(text, text, integer, numeric, numeric, jsonb, boolean);
create or replace function public.save_plan(p_key text, p_name text, p_branches integer, p_monthly numeric, p_yearly numeric, p_features jsonb, p_published boolean,
  p_per_branch boolean default false, p_min_branches integer default 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_per_branch is null or p_min_branches is null or p_min_branches not between 1 and p_branches then
    raise exception 'จำนวนสาขาขั้นต่ำต้องไม่เกินจำนวนสาขาสูงสุด' using errcode = 'P0001';
  end if;
  if p_published and p_monthly is null and p_yearly is null then
    raise exception 'ใส่ราคารายเดือนหรือรายปีก่อนเปิดขาย' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.plans where lower(name) = lower(trim(p_name)) and key is distinct from p_key) then
    raise exception 'มีแพ็กเกจชื่อนี้แล้ว' using errcode = 'P0001';
  end if;
  if p_key is null then
    v_key := 'plan_' || substr(md5(gen_random_uuid()::text), 1, 10);
    insert into public.plans (key, name, branch_quota, monthly_price, yearly_price, features, published, per_branch, min_branches)
    values (v_key, trim(p_name), p_branches, p_monthly, p_yearly, app.clean_features(p_features), p_published, p_per_branch, p_min_branches) returning * into n;
  else
    select * into o from public.plans where key = p_key for update;
    if not found then raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'PT404'; end if;
    if o.per_branch <> p_per_branch and exists (select 1 from public.tenants where plan_key = p_key) then
      raise exception 'มีร้านใช้แพ็กเกจนี้อยู่ เปลี่ยนวิธีคิดราคาไม่ได้ ให้สร้างแพ็กเกจใหม่แล้วซ่อนอันนี้' using errcode = 'P0001';
    end if;
    update public.plans
       set name = trim(p_name), branch_quota = p_branches, monthly_price = p_monthly, yearly_price = p_yearly,
           features = app.clean_features(p_features), published = p_published, per_branch = p_per_branch, min_branches = p_min_branches, updated_at = now(),
           price_raised_at = case when p_monthly > o.monthly_price or p_yearly > o.yearly_price then now() else o.price_raised_at end
     where key = p_key returning * into n;
    for s in
      select t.id from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id
       where t.plan_key = n.key and t.status = 'active' and t.managed_by = 'platform'
         and (case tt.cycle when 'yearly' then tt.deal_yearly is null and n.yearly_price > o.yearly_price
                            else tt.deal_monthly is null and n.monthly_price > o.monthly_price end
              or t.branch_quota_override is null and n.branch_quota < o.branch_quota
              or n.min_branches > o.min_branches and app.billed_branches(t.id, n.key) = n.min_branches
                 and tt.deal_monthly is null and tt.deal_yearly is null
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
end $function$;
revoke all on function public.save_plan(text, text, integer, numeric, numeric, jsonb, boolean, boolean, integer) from public, anon;
grant execute on function public.save_plan(text, text, integer, numeric, numeric, jsonb, boolean, boolean, integer) to authenticated, service_role;

create or replace function public.start_subscription_payment(p_tenant uuid, p_plan text, p_method text, p_cycle text DEFAULT 'monthly'::text, p_expected numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, branches, method, created_by)
  values (t.id, p.key, p_cycle, v_price, app.billed_branches(t.id, p.key), p_method, auth.uid()) returning * into pay;
  return jsonb_build_object('id', pay.id, 'tenantId', t.id, 'amount', pay.amount, 'planName', p.name, 'cycle', p_cycle);
end $function$;

create or replace function public.due_subscription_renewals(p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  due jsonb;
begin
  with shops as (
    select t.id, t.plan_key, tt.cycle, app.plan_price(t.id, t.plan_key, tt.cycle) as price, app.billed_branches(t.id, t.plan_key) as branches, pl.name, c.customer_id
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
    insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, branches, method, automatic)
    select id, plan_key, cycle, price, branches, 'card', true from shops returning id, tenant_id, amount)
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tenantId', m.tenant_id, 'amount', m.amount,
                                               'planName', s.name, 'cycle', s.cycle, 'customerId', s.customer_id)), '[]'::jsonb)
    into due from made m join shops s on s.id = m.tenant_id;
  return due;
end $function$;

create or replace function public.settle_subscription_payment(p_payment uuid, p_charge text, p_status text, p_amount numeric, p_failure text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- By the month, a new branch is simply on the next bill. By the year that would be free for months:
  -- the shop has the branches it paid for, and the team adds more.
  update public.tenant_terms set branch_quota = least(branch_quota, pay.branches)
   where tenant_id = t.id and per_branch and pay.cycle = 'yearly' and pay.branches is not null
     and deal_yearly is null;
  update public.tenants
     set paid_until = v_end, plan_key = pay.plan_key,
         status = case when status = 'trial' then 'active'::public.tenant_status else status end
   where id = t.id;
  perform app.notify_owners(t.id, 'subscription_paid', 'ชำระค่าแพ็กเกจแล้ว',
    'ใช้งานได้ถึง ' || to_char(v_end at time zone 'Asia/Bangkok', 'DD/MM/YYYY'), '/t/' || t.id || '/plan');
  return 'successful';
end $function$;

-- The price list. The old Growth and Chain are no longer sold; a shop on one keeps it.
update public.plans set name = name || ' (เดิม)', published = false, updated_at = now() where key in ('growth', 'chain');
update public.plans set per_branch = true, branch_quota = 20, monthly_price = 590, yearly_price = 5900, updated_at = now() where key = 'starter';
insert into public.plans (key, name, per_branch, min_branches, branch_quota, monthly_price, yearly_price, features) values
  ('pro', 'Pro', true, 1, 20, 990, 9900, '{}'),
  ('chain_branch', 'Chain', true, 5, 500, 790, 7900, '{}');
