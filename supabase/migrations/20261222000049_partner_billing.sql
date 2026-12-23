-- Who pays for a shop's plan.
--
--   managed_by = 'partner'   the partner who opened the shop bills it. The owner is not shown
--                            our plans or prices, cannot pay us, and we never charge or lock it.
--   managed_by = 'platform'  the owner pays us (signed up themselves, or our team opened it).
--
-- take_over_tenant already moves a shop from the partner to us, so the rule follows it.

create or replace function app.payment_overdue(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenants
                  where id = p_tenant and managed_by = 'platform'
                    and (status = 'trial' and paid_until is null and trial_ends_at <= now()
                      or status = 'active' and paid_until + app.payment_grace() <= now()))
$$;

-- A payment row is the start of every charge, ours or automatic: refuse it here and no path is left.
create or replace function app.refuse_partner_billed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tenants where id = new.tenant_id and managed_by = 'partner') then
    raise exception 'พาร์ตเนอร์ที่ดูแลร้านนี้เป็นผู้เก็บค่าบริการ ติดต่อพาร์ตเนอร์ของคุณ' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger refuse_partner_billed before insert on public.subscription_payments
  for each row execute function app.refuse_partner_billed();
revoke execute on function app.refuse_partner_billed() from public, anon, authenticated;

-- As before, for shops that pay us.
create or replace function public.due_subscription_renewals(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  due jsonb;
begin
  with shops as (
    select t.id, t.plan_key, pl.monthly_price, pl.name, c.customer_id
      from public.tenants t
      join public.subscription_cards c on c.tenant_id = t.id and c.auto_renew
      join public.plans pl on pl.key = t.plan_key and pl.monthly_price > 0
     where t.status = 'active' and t.managed_by = 'platform' and t.paid_until < now() + interval '1 day'
       and not exists (select 1 from public.subscription_payments p
                        where p.tenant_id = t.id and (p.status = 'pending' and p.method = 'card'
                           or p.automatic and p.created_at > now() - interval '20 hours'))
       and (select count(*) from public.subscription_payments p
             where p.tenant_id = t.id and p.automatic and p.status <> 'successful'
               and p.created_at > t.paid_until - interval '2 days') < 4
     order by t.paid_until limit least(greatest(coalesce(p_limit, 50), 1), 200)
       for update of t skip locked),
  made as (
    insert into public.subscription_payments (tenant_id, plan_key, amount, method, automatic)
    select id, plan_key, monthly_price, 'card', true from shops returning id, tenant_id, amount)
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tenantId', m.tenant_id, 'amount', m.amount,
                                               'planName', s.name, 'customerId', s.customer_id)), '[]'::jsonb)
    into due from made m join shops s on s.id = m.tenant_id;
  return due;
end $$;

-- As before, plus how each shop came to us.
create or replace function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tenants_by_status', (select coalesce(jsonb_object_agg(status, n), '{}')
                            from (select status, count(*) n from public.tenants group by status) s),
    'tenants_by_plan', (select coalesce(jsonb_object_agg(plan_key, n), '{}')
                          from (select plan_key, count(*) n from public.tenants group by plan_key) s),
    'partner_managed', (select count(*) from public.tenants where managed_by = 'partner'),
    'branches_active', (select count(*) from public.branches where active),
    'new_tenants_30d', (select count(*) from public.tenants where created_at >= now() - interval '30 days'),
    'orders_24h', (select count(*) from public.orders where created_at >= now() - interval '24 hours'),
    'active_support_grants', (select count(*) from public.support_grants
                               where revoked_at is null and expires_at > now()),
    'tenants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'slug', t.slug, 'status', t.status, 'plan', t.plan_key,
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
