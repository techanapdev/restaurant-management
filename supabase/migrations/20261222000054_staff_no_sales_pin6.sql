-- Sales summaries are for people who may read reports (branch managers and up). Cashiers, waiters and
-- the kitchen could open the branch summary because it only relied on being able to read bills.
CREATE OR REPLACE FUNCTION public.branch_today(p_branch uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with b as (
    select id, timezone, app.day_start(timezone) as since from public.branches
     where id = p_branch and app.can_at(tenant_id, id, 'report.read')
  )
  select jsonb_build_object(
    'since', b.since,
    'sales', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid' and closed_at >= b.since),
    'sales_same_time_yesterday', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid'
                 and closed_at >= b.since - interval '1 day' and closed_at < now() - interval '1 day'),
    'hourly', (
      select jsonb_agg(jsonb_build_object('hour', h, 'sales', coalesce(s.sales, 0)) order by h)
        from generate_series(0, 23) h
        left join (select extract(hour from closed_at at time zone b.timezone)::int as hour, sum(total) as sales
                     from public.bills
                    where branch_id = b.id and status = 'paid' and closed_at >= b.since
                    group by 1) s on s.hour = h),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select method, sum(amount) as amount from public.payments
               where branch_id = b.id and status = 'confirmed' and created_at >= b.since
                 and not exists (select 1 from public.bills v where v.id = bill_id and v.status = 'voided')
               group by method) t
    ), '[]'),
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
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'sales', sales) order by qty desc, name)
        from (select coalesce(mi.name, g.name) as name, g.qty, g.sales
                from (select oi.menu_item_id, min(oi.name) as name, sum(oi.qty)::int as qty,
                             sum(oi.qty * oi.unit_price) as sales
                        from public.order_items oi
                       where oi.branch_id = b.id and oi.status <> 'voided' and oi.created_at >= b.since
                       group by oi.menu_item_id, case when oi.menu_item_id is null then oi.name end) g
                left join public.menu_items mi on mi.id = g.menu_item_id
               order by 2 desc, 1 limit 5) t
    ), '[]')
  )
  from b
$function$;

CREATE OR REPLACE FUNCTION public.brand_overview(p_tenant uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
           (bl.closed_at at time zone br.timezone)::date as local_day
      from public.bills bl join br on br.id = bl.branch_id
     where bl.status = 'paid' and bl.closed_at >= br.prev_since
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
               'bills_period', (select count(*) from paid where branch_id = br.id and closed_at >= br.since)
             ) order by br.name)
        from br
    ), '[]'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', d.day, 'sales', coalesce(s.sales, 0), 'bills', coalesce(s.bills, 0)
             ) order by d.day)
        from days d
        left join (select local_day, sum(total) as sales, count(*) as bills
                     from paid where closed_at >= since group by local_day) s on s.local_day = d.day
    ), '[]'),
    'previous_sales', (select coalesce(sum(total), 0) from paid where closed_at < since),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select pm.method, sum(pm.amount) as amount
                from public.payments pm join br on br.id = pm.branch_id
               where pm.status = 'confirmed' and pm.created_at >= br.since
                 and not exists (select 1 from public.bills v where v.id = pm.bill_id and v.status = 'voided')
               group by pm.method) t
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
                'limit', coalesce(t.branch_quota_override, p.branch_quota),
                'plan', p.name)
                from public.tenants t join public.plans p on p.key = t.plan_key where t.id = p_tenant)
  )
$function$;

-- A staff PIN is exactly six digits. Shorter PINs set before this must be set again by the manager.
CREATE OR REPLACE FUNCTION app.check_pin(p_pin text)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
begin
  if p_pin is null or p_pin !~ '^\d{6}$' then
    raise exception 'PIN ต้องเป็นตัวเลข 6 หลัก';
  end if;
  if p_pin ~ '^(\d)\1+$' or '0123456789' like '%' || p_pin || '%' or '9876543210' like '%' || p_pin || '%' then
    raise exception 'PIN เดาง่ายเกินไป (เลขซ้ำหรือเรียงกัน)';
  end if;
end $function$;
