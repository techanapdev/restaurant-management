-- What the platform admin has to act on, for the admin dashboard.
--
-- platform_overview() counts things; this answers "which shops need us":
--   setup     shops not open yet: owner not in, invitation expiring or expired
--   devices   branches whose POS or print bridge stopped checking in, failed prints
--   quiet     open shops whose orders this week fell to half of last week or less
--   sales     paid bills across the platform, per day (30 days), and the top shops
--   imports   data imports still open: not approved yet, or waiting to finish
--   support   setup-team access live now, and how much each grant changed
--   partners  shops each partner sold, and their paid sales in 30 days
-- Admin only, like platform_overview. Lists are capped; counts are not.

create or replace function public.platform_attention() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'now', now(),
    -- Shops not open yet, oldest first.
    'setup', coalesce((
      select jsonb_agg(s order by s.created_at) from (
        select t.id, t.name, t.slug, t.status, t.created_at,
               (now()::date - t.created_at::date) as days_waiting,
               t.owner_user_id is not null as owner_joined,
               (select max(i.expires_at) from public.tenant_invitations i
                 where i.tenant_id = t.id and i.accepted_at is null) as invite_expires_at,
               (select count(*) from public.branches b where b.tenant_id = t.id) as branches,
               (select count(*) from public.menu_items m where m.tenant_id = t.id) as menu_items
          from public.tenants t
         where t.opened_at is null and t.status in ('trial', 'active')
         order by t.created_at limit 50) s
    ), '[]'),

    -- Branches with a device that should be online but is not, or failed prints today.
    -- A bridge polls every few seconds; a POS checks in when used. Quiet = 10 min / 24 h.
    'devices', coalesce((
      select jsonb_agg(d order by d.failed_prints_24h desc, d.tenant_name, d.branch_name) from (
        select b.id as branch_id, b.name as branch_name, t.id as tenant_id, t.name as tenant_name,
               (select max(pb.last_seen_at) from public.print_bridges pb
                 where pb.branch_id = b.id and pb.revoked_at is null) as bridge_seen_at,
               (select count(*) from public.print_bridges pb
                 where pb.branch_id = b.id and pb.revoked_at is null) as bridges,
               (select max(pd.last_seen_at) from public.pos_devices pd
                 where pd.branch_id = b.id and pd.revoked_at is null) as pos_seen_at,
               (select count(*) from public.pos_devices pd
                 where pd.branch_id = b.id and pd.revoked_at is null) as pos_devices,
               (select count(*) from public.print_jobs j
                 where j.branch_id = b.id and j.status = 'failed' and j.created_at >= now() - interval '24 hours') as failed_prints_24h
          from public.branches b join public.tenants t on t.id = b.tenant_id
         where b.active and t.status in ('trial', 'active')) d
       where (d.bridges > 0 and (d.bridge_seen_at is null or d.bridge_seen_at < now() - interval '10 minutes'))
          or (d.pos_devices > 0 and (d.pos_seen_at is null or d.pos_seen_at < now() - interval '24 hours'))
          or d.failed_prints_24h > 0
    ), '[]'),

    -- Open shops that went quiet: this week's orders at half of last week's or less.
    'quiet', coalesce((
      select jsonb_agg(q order by q.prev_7d - q.last_7d desc) from (
        select t.id, t.name, t.slug,
               (select count(*) from public.orders o
                 where o.tenant_id = t.id and o.created_at >= now() - interval '7 days') as last_7d,
               (select count(*) from public.orders o
                 where o.tenant_id = t.id and o.created_at >= now() - interval '14 days'
                   and o.created_at < now() - interval '7 days') as prev_7d
          from public.tenants t
         where t.opened_at is not null and t.status = 'active') q
       where q.prev_7d >= 10 and q.last_7d * 2 <= q.prev_7d
    ), '[]'),

    -- Paid sales on the platform (baht, Bangkok days), and the shops that sold most.
    'sales_daily', (
      select jsonb_agg(jsonb_build_object('date', d.day::date, 'sales', coalesce(s.sales, 0), 'bills', coalesce(s.bills, 0))
                       order by d.day)
        from generate_series(v_today - 29, v_today, interval '1 day') d(day)
        left join (select (bl.closed_at at time zone 'Asia/Bangkok')::date as day, sum(bl.total) as sales, count(*) as bills
                     from public.bills bl
                    where bl.status = 'paid' and bl.closed_at >= (v_today - 29)::timestamp at time zone 'Asia/Bangkok'
                    group by 1) s on s.day = d.day::date
    ),
    'top_shops', coalesce((
      select jsonb_agg(x order by x.sales desc) from (
        select t.id, t.name, sum(bl.total) as sales, count(*) as bills
          from public.bills bl join public.tenants t on t.id = bl.tenant_id
         where bl.status = 'paid' and bl.closed_at >= (v_today - 29)::timestamp at time zone 'Asia/Bangkok'
         group by t.id, t.name order by 3 desc limit 5) x
    ), '[]'),

    -- Data imports not finished, oldest first.
    'imports', coalesce((
      select jsonb_agg(r order by r.created_at) from (
        select r.id, r.tenant_id, t.name as tenant_name, r.source_system, r.created_at,
               r.approved_at is not null as approved,
               (select count(*) from jsonb_each(r.entities) e where e.value ->> 'status' = 'applied') as entities_applied,
               (select count(*) from jsonb_each(r.entities)) as entities_total
          from migration.runs r join public.tenants t on t.id = r.tenant_id
         where r.status = 'open'
         order by r.created_at limit 50) r
    ), '[]'),

    -- Setup-team access live now: who, in which shop, why, until when, what they changed.
    'support', coalesce((
      select jsonb_agg(g order by g.expires_at) from (
        select g.id, t.id as tenant_id, t.name as tenant_name,
               coalesce(p.display_name, '') as staff_name, g.role_key, g.reason, g.starts_at, g.expires_at,
               (select count(*) from public.audit_log a where a.via_grant_id = g.id) as changes,
               (select max(a.at) from public.audit_log a where a.via_grant_id = g.id) as last_change_at
          from public.support_grants g
          join public.tenants t on t.id = g.tenant_id
          left join public.profiles p on p.user_id = g.user_id
         where g.revoked_at is null and g.starts_at <= now() and g.expires_at > now()
         order by g.expires_at limit 50) g
    ), '[]'),

    -- Shops each partner sold and their paid sales in 30 days (commission is worked out elsewhere).
    'partners', coalesce((
      select jsonb_agg(x order by x.sales desc, x.name) from (
        select pa.id, pa.name, pa.commission_rate, count(t.id) as shops,
               coalesce(sum((select sum(bl.total) from public.bills bl
                              where bl.tenant_id = t.id and bl.status = 'paid'
                                and bl.closed_at >= (v_today - 29)::timestamp at time zone 'Asia/Bangkok')), 0) as sales
          from public.partners pa left join public.tenants t on t.sold_by_partner_id = pa.id
         where pa.active
         group by pa.id, pa.name, pa.commission_rate) x
    ), '[]')
  );
end $$;

revoke execute on function public.platform_attention() from public, anon;
grant execute on function public.platform_attention() to authenticated;
