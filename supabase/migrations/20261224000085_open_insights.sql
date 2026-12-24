-- Summaries for AI assistants, read with a shop's API key: takings per day and hour, and what people order.
-- Like the rest of the open API: nothing about customers or staff.

-- The branches a key may read here, each with the dates' edges in its own time zone.
create function app.open_days(p_key public.api_keys, p_branch uuid, p_from date, p_to date)
returns table (branch_id uuid, branch_name text, tz text, since timestamptz, until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from >= 92 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 92 วัน' using errcode = 'P0001';
  end if;
  if p_branch is not null then
    perform app.assert_own_branch(p_key.tenant_id, p_branch);
    if p_key.branch_id <> p_branch then
      raise exception 'คีย์นี้ใช้กับสาขานี้ไม่ได้' using errcode = 'PT403';
    end if;
  end if;
  return query
    select b.id, b.name, b.timezone, p_from::timestamp at time zone b.timezone, (p_to + 1)::timestamp at time zone b.timezone
      from public.branches b
     where b.tenant_id = p_key.tenant_id and (coalesce(p_branch, p_key.branch_id) is null or b.id = coalesce(p_branch, p_key.branch_id));
end $$;

create function public.api_sales(p_hash text, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return (
    with d as materialized (select * from app.open_days(k, p_branch, p_from, p_to)),
    paid as materialized (
      select d.branch_id, d.branch_name, b.closed_at at time zone d.tz as at, b.total, b.discount
        from d join public.bills b on b.branch_id = d.branch_id and b.status = 'paid' and b.closed_at >= d.since and b.closed_at < d.until
    )
    select jsonb_build_object(
      'days', coalesce((select jsonb_agg(jsonb_build_object('branch_id', x.branch_id, 'branch', x.branch_name, 'date', x.day, 'sales', x.sales, 'bills', x.bills, 'discounts', x.discounts) order by x.day, x.branch_name)
                          from (select branch_id, branch_name, at::date as day, sum(total) as sales, count(*) as bills, sum(discount) as discounts from paid group by 1, 2, 3) x), '[]'),
      'hours', coalesce((select jsonb_agg(jsonb_build_object('hour', x.hour, 'sales', x.sales, 'bills', x.bills) order by x.hour)
                           from (select extract(hour from at)::int as hour, sum(total) as sales, count(*) as bills from paid group by 1) x), '[]'),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('method', x.method, 'amount', x.amount) order by x.amount desc)
                              from (select p.method, sum(p.amount) as amount from d join public.payments p
                                      on p.branch_id = d.branch_id and p.status = 'confirmed' and p.confirmed_at >= d.since and p.confirmed_at < d.until group by 1) x), '[]')));
end $$;

-- What was ordered (cancelled dishes left out), and what is ordered together.
create function public.api_dishes(p_hash text, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return (
    with d as materialized (select * from app.open_days(k, p_branch, p_from, p_to)),
    made as materialized (
      select i.order_id, i.menu_item_id, coalesce(m.name, split_part(i.name, ' · ', 1)) as name, c.name as category, i.qty, i.qty * i.unit_price as sales,
             extract(hour from i.created_at at time zone d.tz)::int as hour,
             array(select o ->> 'name' from jsonb_array_elements(i.modifiers) o order by 1) as options
        from d join public.order_items i on i.branch_id = d.branch_id and i.created_at >= d.since and i.created_at < d.until and i.status <> 'voided'
        left join public.menu_items m on m.id = i.menu_item_id left join public.menu_categories c on c.id = m.category_id
    ),
    dishes as materialized (select distinct order_id, name from made)
    select jsonb_build_object(
      'orders', (select count(distinct order_id) from made),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'category', x.category, 'options', x.options, 'hour', x.hour, 'qty', x.qty, 'sales', x.sales))
                          from (select name, category, options, hour, sum(qty) as qty, sum(sales) as sales from made group by 1, 2, 3, 4) x), '[]'),
      'pairs', coalesce((select jsonb_agg(jsonb_build_object('a', x.a, 'b', x.b, 'orders', x.orders) order by x.orders desc, x.a, x.b)
                           from (select a.name as a, b.name as b, count(*) as orders from dishes a join dishes b on b.order_id = a.order_id and b.name > a.name
                                  group by 1, 2 having count(*) >= 3 order by 3 desc, 1, 2 limit 10) x), '[]'),
      'ingredients', case when app.has_feature(k.tenant_id, 'stock') then coalesce((
        select jsonb_agg(jsonb_build_object('name', x.name, 'unit', x.unit, 'qty', x.qty, 'cost', x.cost) order by x.cost desc nulls last, x.name)
          from (select g.name, g.unit, sum(u.qty * l.qty) as qty, round(sum(u.qty * l.qty) * g.unit_cost, 2) as cost
                  from (select menu_item_id, sum(qty) as qty from made group by 1) u
                  join public.recipe_lines l on l.menu_item_id = u.menu_item_id and l.tenant_id = k.tenant_id
                  join public.ingredients g on g.id = l.ingredient_id group by g.id, g.name, g.unit, g.unit_cost) x), '[]') end));
end $$;

revoke execute on function app.open_days(public.api_keys, uuid, date, date), public.api_sales(text, uuid, date, date), public.api_dishes(text, uuid, date, date) from public, anon, authenticated;
grant execute on function public.api_sales(text, uuid, date, date), public.api_dishes(text, uuid, date, date) to service_role;
