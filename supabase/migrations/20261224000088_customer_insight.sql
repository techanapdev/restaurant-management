-- Deeper questions about customers, for the shop's own AI apps: who comes back and after which dishes,
-- how groups of different sizes behave, and what a dish earns. Counts only, never a person: a group of
-- fewer than five members is not shown. And the ground for comparing with other shops, closed until terms are published.

create function public.api_returning(p_hash text, p_branch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  if p_branch is not null then
    perform app.assert_own_branch(k.tenant_id, p_branch);
    if k.branch_id <> p_branch then raise exception 'คีย์นี้ใช้กับสาขานี้ไม่ได้' using errcode = 'PT403'; end if;
  end if;
  return (
    with b as materialized (
      select b.id, b.customer_id, b.total, b.closed_at, (b.closed_at at time zone r.timezone)::date as day
        from public.bills b join public.branches r on r.id = b.branch_id
       where b.tenant_id = k.tenant_id and b.status = 'paid' and b.closed_at > now() - interval '365 days'
         and (coalesce(p_branch, k.branch_id) is null or b.branch_id = coalesce(p_branch, k.branch_id))),
    -- Several bills in a day are one visit.
    v as materialized (select customer_id, day, sum(total) as spent, lag(day) over (partition by customer_id order by day) as last_day
                         from b where customer_id is not null group by 1, 2),
    m as materialized (select customer_id, count(*) as visits, sum(spent) as spent, min(day) as first_day, max(day) as last_day,
                              percentile_cont(0.5) within group (order by day - last_day) as gap from v group by 1),
    g as (select case when visits = 1 then 1 when visits <= 3 then 2 when visits <= 9 then 3 else 4 end as n, count(*) as members, round(avg(spent / visits), 2) as per_visit, sum(spent) as spent from m group by 1),
    -- First visits old enough to know whether the member came back within 30 days.
    f as materialized (select m.customer_id, m.first_day, exists (select 1 from v where v.customer_id = m.customer_id and v.day > m.first_day and v.day <= m.first_day + 30) as again
                         from m where m.first_day <= current_date - 30),
    d as (select distinct f.customer_id, f.again, i.menu_item_id
            from f join b on b.customer_id = f.customer_id and b.day = f.first_day
            join public.bill_lines l on l.bill_id = b.id join public.order_items i on i.id = l.order_item_id where i.status <> 'voided')
    select jsonb_build_object(
      'bills', (select count(*) from b), 'member_bills', (select count(*) from b where customer_id is not null),
      'average_bill', (select round(avg(total), 2) from b where customer_id is null), 'average_member_bill', (select case when count(distinct customer_id) >= 5 then round(avg(total), 2) end from b where customer_id is not null),
      'members', (select count(*) from m),
      'by_visits', (select jsonb_agg(jsonb_build_object('visits', (array['1', '2-3', '4-9', '10+'])[x.n], 'members', case when g.members >= 5 then g.members end,
                       'per_visit', case when g.members >= 5 then g.per_visit end, 'spent', case when g.members >= 5 then g.spent end) order by x.n) from generate_series(1, 4) x(n) left join g using (n)),
      'usual_gap_days', (select case when count(*) >= 5 then percentile_cont(0.5) within group (order by day - last_day) end from v where last_day is not null),
      -- Came at least three times, and now away for more than twice their usual gap.
      'regulars_away', (select case when count(*) >= 5 or count(*) = 0 then count(*) end from m where visits >= 3 and current_date - last_day > greatest(14, 2 * gap)),
      'first_visits', (select count(*) from f), 'came_back_percent', (select case when count(*) >= 5 then round(100.0 * count(*) filter (where again) / count(*), 1) end from f),
      'first_dishes', coalesce((select jsonb_agg(jsonb_build_object('dish', x.name, 'members', x.members, 'came_back_percent', x.percent) order by x.percent desc, x.members desc, x.name)
                                  from (select i.name, count(*) as members, round(100.0 * count(*) filter (where d.again) / count(*), 1) as percent
                                          from d join public.menu_items i on i.id = d.menu_item_id group by i.id, i.name having count(*) >= 5 order by 2 desc, 1 limit 30) x), '[]')));
end $$;

create function public.api_visits(p_hash text, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return (
    with d as materialized (select * from app.open_days(k, p_branch, p_from, p_to)),
    s as materialized (
      select t.id, t.guests_adult + t.guests_child as guests, t.guests_child > 0 as kids, extract(isodow from t.opened_at at time zone d.tz)::int as dow, extract(hour from t.opened_at at time zone d.tz)::int as hour,
             extract(epoch from t.closed_at - t.opened_at) / 60 as minutes, (select sum(b.total) from public.bills b where b.session_id = t.id and b.status = 'paid') as total
        from d join public.table_sessions t on t.branch_id = d.branch_id and t.opened_at >= d.since and t.opened_at < d.until and t.closed_at is not null),
    p as (select *, case when guests <= 1 then '1' when guests = 2 then '2' when guests <= 4 then '3-4' when guests <= 6 then '5-6' else '7+' end as size from s where total > 0 and guests > 0)
    select jsonb_build_object(
      'tables', (select count(*) from p), 'guests', (select coalesce(sum(guests), 0) from p), 'with_children', (select count(*) from p where kids),
      'by_size', coalesce((select jsonb_agg(to_jsonb(x) order by x.guests) from (select size as guests, count(*) as tables, round(avg(total), 2) as average_bill, round(sum(total) / sum(guests), 2) as per_guest,
                    round(percentile_cont(0.5) within group (order by minutes)) as usual_minutes from p group by 1) x), '[]'),
      'by_weekday', coalesce((select jsonb_agg(to_jsonb(x) order by x.weekday) from (select dow as weekday, count(*) as tables, sum(guests) as guests, round(sum(total) / sum(guests), 2) as per_guest from p group by 1) x), '[]'),
      'by_hour', coalesce((select jsonb_agg(to_jsonb(x) order by x.hour) from (select hour, count(*) as tables, sum(guests) as guests from p group by 1) x), '[]')));
end $$;

-- What one plate costs, for dishes whose whole recipe has prices.
create function public.api_dish_costs(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  if not app.has_feature(k.tenant_id, 'stock') then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'cost', x.cost) order by x.name)
                     from (select m.name, round(sum(l.qty * g.unit_cost), 2) as cost from public.menu_items m join public.recipe_lines l on l.menu_item_id = m.id join public.ingredients g on g.id = l.ingredient_id
                            where m.tenant_id = k.tenant_id and m.active group by m.id, m.name having bool_and(g.unit_cost is not null)) x), '[]');
end $$;

-- Comparing with other shops. A shop gives its numbers to the pool and gets the pool's in return, under
-- terms its owner agreed to. There are no terms yet, so nobody can agree and nothing is shared.
create table public.market_terms (
  version      text primary key check (version ~ '^[A-Za-z0-9._-]{1,20}$'),
  body         text not null,
  published_at timestamptz not null default now()
);
create table public.market_sharing (
  tenant_id     uuid primary key references public.tenants (id) on delete cascade,
  terms_version text not null references public.market_terms (version),
  agreed_by     uuid references auth.users (id) on delete set null,
  agreed_at     timestamptz not null default now()
);
create index on public.market_sharing (terms_version);
create index on public.market_sharing (agreed_by) where agreed_by is not null;
alter table public.market_terms enable row level security;
alter table public.market_sharing enable row level security;
revoke all on public.market_terms, public.market_sharing from anon, authenticated;
create trigger audit after insert or update or delete on public.market_sharing for each row execute function app.audit();

create function public.set_market_sharing(p_tenant uuid, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_owner(p_tenant);
  if p_version is null then
    delete from public.market_sharing where tenant_id = p_tenant;
  elsif p_version is distinct from (select version from public.market_terms order by published_at desc limit 1) then
    raise exception 'ยังไม่เปิดให้เทียบกับร้านอื่น หรือข้อตกลงเปลี่ยนแล้ว' using errcode = 'P0001';
  else
    insert into public.market_sharing (tenant_id, terms_version, agreed_by) values (p_tenant, p_version, auth.uid())
    on conflict (tenant_id) do update set terms_version = excluded.terms_version, agreed_by = excluded.agreed_by, agreed_at = now() where market_sharing.terms_version <> excluded.terms_version;
  end if;
end $$;

-- Every shop counts once, a dish needs ten shops, and prices are rounded, so no shop can be read out of it.
create function public.api_market(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.api_keys := app.api_key(p_hash);
  v_terms text := (select version from public.market_terms order by published_at desc limit 1);
begin
  if v_terms is null then return jsonb_build_object('open', false); end if;
  if not exists (select 1 from public.market_sharing where tenant_id = k.tenant_id and terms_version = v_terms) then return jsonb_build_object('open', true, 'joined', false); end if;
  return (
    with sold as materialized (
      select i.tenant_id, i.menu_item_id, sum(i.qty) as qty from public.market_sharing s join public.tenants t on t.id = s.tenant_id and t.status = 'active' join public.order_items i on i.tenant_id = s.tenant_id
       where s.terms_version = v_terms and i.status <> 'voided' and i.created_at >= current_date - 30 and i.created_at < current_date group by 1, 2),
    shop as (select tenant_id, sum(qty) as qty from sold group by 1 having sum(qty) >= 100),
    dish as (select lower(regexp_replace(trim(m.name), '\s+', ' ', 'g')) as name, sold.tenant_id, avg(m.price) as price, sum(sold.qty) / max(shop.qty) as share
               from sold join shop using (tenant_id) join public.menu_items m on m.id = sold.menu_item_id group by 1, 2)
    select jsonb_build_object('open', true, 'joined', true, 'days', 30, 'dishes', coalesce(jsonb_agg(to_jsonb(x) order by x.usual_percent_of_dishes desc, x.dish), '[]'))
      from (select name as dish, count(*) / 5 * 5 as shops_at_least, round(percentile_cont(0.25) within group (order by price) / 5) * 5 as price_low, round(percentile_cont(0.5) within group (order by price) / 5) * 5 as price_usual,
                   round(percentile_cont(0.75) within group (order by price) / 5) * 5 as price_high, round((100 * percentile_cont(0.5) within group (order by share))::numeric, 1) as usual_percent_of_dishes
              from dish group by 1 having count(*) >= 10 order by 6 desc limit 100) x);
end $$;

revoke execute on function public.api_returning(text, uuid), public.api_visits(text, uuid, date, date), public.api_dish_costs(text), public.api_market(text), public.set_market_sharing(uuid, text) from public, anon, authenticated;
grant execute on function public.api_returning(text, uuid), public.api_visits(text, uuid, date, date), public.api_dish_costs(text), public.api_market(text) to service_role;
grant execute on function public.set_market_sharing(uuid, text) to authenticated;
