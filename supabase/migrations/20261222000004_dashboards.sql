-- Dashboard read models. Tenant dashboards run as the caller (RLS applies);
-- the platform overview is admin-only and aggregates across tenants.
-- "Today" uses the branch's own timezone.

create or replace function app.day_start(p_tz text, p_at timestamptz default now()) returns timestamptz
language sql immutable as $$
  select date_trunc('day', p_at at time zone p_tz) at time zone p_tz
$$;

-- Branch manager: today at one branch.
create or replace function public.branch_today(p_branch uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with b as (
    select id, app.day_start(timezone) as since from public.branches where id = p_branch
  )
  select jsonb_build_object(
    'since', b.since,
    'sales', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid' and closed_at >= b.since),
    'bills_paid', (select count(*) from public.bills
                    where branch_id = b.id and status = 'paid' and closed_at >= b.since),
    'bills_open', (select count(*) from public.bills where branch_id = b.id and status = 'open'),
    'open_sessions', (select count(*) from public.table_sessions where branch_id = b.id and status <> 'closed'),
    'guests_seated', (select coalesce(sum(guests_adult + guests_child), 0) from public.table_sessions
                       where branch_id = b.id and status <> 'closed'),
    'pending_payments', (select count(*) from public.payments where branch_id = b.id and status = 'pending'),
    'kitchen_backlog', (select count(*) from public.order_items
                         where branch_id = b.id and status in ('pending', 'sent', 'preparing')),
    'ready_to_serve', (select count(*) from public.order_items where branch_id = b.id and status = 'ready'),
    'voided_items', (select count(*) from public.order_items
                      where branch_id = b.id and status = 'voided' and status_at >= b.since),
    'staff_assigned', (select count(distinct user_id) from public.role_assignments
                        where branch_id = b.id and starts_at <= now() and (ends_at is null or ends_at > now())),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty) order by qty desc)
        from (select name, sum(qty)::int as qty from public.order_items
               where branch_id = b.id and status <> 'voided' and created_at >= b.since
               group by name order by 2 desc limit 5) t
    ), '[]')
  )
  from b
$$;

-- Owner / brand manager: compare branches over the last N days.
create or replace function public.brand_overview(p_tenant uuid, p_days int default 7) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with br as (
    select id, name, code, active, app.day_start(timezone) as today,
           app.day_start(timezone) - make_interval(days => greatest(p_days, 1) - 1) as since
      from public.branches where tenant_id = p_tenant
  )
  select jsonb_build_object(
    'days', greatest(p_days, 1),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', br.id, 'name', br.name, 'code', br.code, 'active', br.active,
               'sales_today', (select coalesce(sum(total), 0) from public.bills
                                where branch_id = br.id and status = 'paid' and closed_at >= br.today),
               'sales_period', (select coalesce(sum(total), 0) from public.bills
                                 where branch_id = br.id and status = 'paid' and closed_at >= br.since),
               'bills_period', (select count(*) from public.bills
                                 where branch_id = br.id and status = 'paid' and closed_at >= br.since)
             ) order by br.name)
        from br
    ), '[]'),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty) order by qty desc)
        from (select oi.name, sum(oi.qty)::int as qty
                from public.order_items oi join br on br.id = oi.branch_id
               where oi.status <> 'voided' and oi.created_at >= br.since
               group by oi.name order by 2 desc limit 10) t
    ), '[]'),
    'quota', (select jsonb_build_object(
                'used', (select count(*) from public.branches where tenant_id = t.id and active),
                'limit', coalesce(t.branch_quota_override, p.branch_quota),
                'plan', p.name)
                from public.tenants t join public.plans p on p.key = t.plan_key where t.id = p_tenant)
  )
$$;

-- Platform admin: all tenants.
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
               'managed_by', t.managed_by, 'created_at', t.created_at,
               'branches', (select count(*) from public.branches b where b.tenant_id = t.id and b.active),
               'orders_7d', (select count(*) from public.orders o
                              where o.tenant_id = t.id and o.created_at >= now() - interval '7 days'),
               'has_owner', t.owner_user_id is not null
             ) order by t.created_at desc)
        from public.tenants t
    ), '[]')
  );
end $$;

revoke execute on function public.branch_today, public.brand_overview, public.platform_overview from public, anon;
grant execute on function public.branch_today, public.brand_overview, public.platform_overview to authenticated;
