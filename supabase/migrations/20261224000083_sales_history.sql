-- What a branch sold per day, and dishes ordered per day, for the forecast and prep list.
-- The guess itself is in packages/restaurant/src/forecast.ts. Days end the day before p_before:
-- a day still going on would pull averages down.

create function public.sales_history(p_branch uuid, p_before date, p_days int default 84) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d       record;
  v_stock boolean;
begin
  select * into d from app.report_days(p_branch, p_before - p_days, p_before - 1, 92);
  v_stock := app.has_feature(d.tenant, 'stock') and app.can_at(d.tenant, p_branch, 'stock.read');
  return jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', x.day, 'sales', x.sales, 'bills', x.bills) order by x.day)
        from (select (b.closed_at at time zone d.tz)::date as day, count(*) as bills,
                     round(sum(b.total - b.vat), 2) as sales
                from public.bills b
               where b.branch_id = p_branch and b.status = 'paid' and b.closed_at >= d.since and b.closed_at < d.until
               group by 1) x), '[]'),
    -- Everything the kitchen made, buffet dishes too; only what is still on the menu.
    'dishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'category', c.name, 'days', x.days) order by m.name)
        from (select y.menu_item_id, jsonb_object_agg(y.day, y.qty) as days
                from (select i.menu_item_id, (i.created_at at time zone d.tz)::date as day, sum(i.qty) as qty
                        from public.order_items i
                       where i.branch_id = p_branch and i.status <> 'voided' and i.menu_item_id is not null
                         and i.created_at >= d.since and i.created_at < d.until
                       group by 1, 2) y
               group by y.menu_item_id) x
        join public.menu_items m on m.id = x.menu_item_id and m.active
        left join public.menu_categories c on c.id = m.category_id), '[]'),
    'ingredients', case when v_stock then coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'unit', g.unit, 'onHand', s.on_hand, 'perDish', r.per_dish) order by g.name)
        from (select l.ingredient_id, jsonb_object_agg(l.menu_item_id, l.qty) as per_dish
                from public.recipe_lines l where l.tenant_id = d.tenant group by l.ingredient_id) r
        join public.ingredients g on g.id = r.ingredient_id and g.active
        left join public.branch_stock s on s.ingredient_id = g.id and s.branch_id = p_branch), '[]') end);
end $$;
revoke execute on function public.sales_history(uuid, date, int) from public, anon;
grant execute on function public.sales_history(uuid, date, int) to authenticated;
