-- What platform admins need to plan cash: who pays us, when the next payments fall due, what came in,
-- who is late, and what partners have earned on the shops they sold and we bill.
-- Shops a partner bills are counted but bring us nothing here: what a partner pays us is not in the system.
create or replace function public.platform_finance() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month timestamp := date_trunc('month', now() at time zone 'Asia/Bangkok');
  r jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  with shops as (
    select t.id, t.name, pl.name as plan, pl.branch_quota, coalesce(pl.monthly_price, 0) as price, t.paid_until, t.trial_ends_at,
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
      left join public.subscription_cards c on c.tenant_id = t.id),
  due as ( -- the next payment of each shop; a late one is expected now
    select s.*, greatest(case when s.state = 'trial' then s.trial_ends_at else s.paid_until end, now()) as due_at
      from shops s where s.state in ('paying', 'grace', 'trial')),
  paid as (
    select p.amount, p.settled_at, date_trunc('month', p.settled_at at time zone 'Asia/Bangkok') as month, t.sold_by_partner_id
      from public.subscription_payments p join public.tenants t on t.id = p.tenant_id where p.status = 'successful')
  select jsonb_build_object(
    'now', now(),
    'states', coalesce((select jsonb_object_agg(state, jsonb_build_object('shops', n, 'monthly', m))
                 from (select state, count(*) n, sum(price) m from shops group by state) x), '{}'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('plan', plan, 'shops', n, 'monthly', m) order by branch_quota)
                from (select plan, branch_quota, count(*) n, sum(price) m from shops where state in ('paying', 'grace') group by 1, 2) x), '[]'),
    'received', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'),
                         'amount', (select coalesce(sum(amount), 0) from paid where month = g)) order by g)
                   from generate_series(v_month - interval '5 months', v_month, interval '1 month') g),
    -- First payments by month from now; each shop then pays every month (see cashForecast).
    'firstDue', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'auto', a, 'manual', b, 'trial', c) order by m)
                   from (select to_char(due_at at time zone 'Asia/Bangkok', 'YYYY-MM') m,
                                coalesce(sum(price) filter (where state <> 'trial' and auto), 0) a,
                                coalesce(sum(price) filter (where state <> 'trial' and not auto), 0) b,
                                coalesce(sum(price) filter (where state = 'trial'), 0) c from due group by 1) x), '[]'),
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
revoke execute on function public.platform_finance() from public, anon;
grant execute on function public.platform_finance() to authenticated;
