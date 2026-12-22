-- Takeaway and delivery prices per menu item (requirement-form item 6).
--
-- The dine-in price stays the base. A brand may set a different takeaway
-- and/or delivery price per item; a branch may override any of the three.
-- Empty means "same as the dine-in price". Resolution (also in
-- @rm/restaurant pricing.ts):
--   channel price = branch channel override
--                 ?? brand channel price
--                 ?? (branch base override ?? brand base price)
-- takeaway -> takeaway price; delivery -> delivery price; dine-in, QR and
-- LINE -> the base price. Packaging (box fee) is an ordinary menu item.

alter table public.menu_items
  add column takeaway_price numeric(12,2) check (takeaway_price >= 0),
  add column delivery_price numeric(12,2) check (delivery_price >= 0);
alter table public.menu_item_branch_overrides
  add column takeaway_price numeric(12,2) check (takeaway_price >= 0),
  add column delivery_price numeric(12,2) check (delivery_price >= 0);

-- New columns go last so the view's existing columns keep their positions.
create or replace view public.branch_menu with (security_invoker = true) as
select b.id as branch_id,
       mi.tenant_id,
       mi.id as menu_item_id,
       mi.category_id,
       mi.name,
       mi.description,
       mi.image_url,
       mi.attributes,
       mi.sort,
       coalesce(o.price, mi.price) as price,
       mi.active and coalesce(o.available, true) as available,
       coalesce(o.station_key, mi.station_key) as station_key,
       mi.image_path,
       coalesce(o.takeaway_price, mi.takeaway_price, o.price, mi.price) as takeaway_price,
       coalesce(o.delivery_price, mi.delivery_price, o.price, mi.price) as delivery_price
  from public.menu_items mi
  join public.branches b on b.tenant_id = mi.tenant_id
  left join public.menu_item_branch_overrides o on o.branch_id = b.id and o.menu_item_id = mi.id;

create or replace function app.channel_price(
  p_channel public.order_channel, p_base numeric, p_takeaway numeric, p_delivery numeric
) returns numeric language sql immutable set search_path = '' as $$
  select case p_channel
           when 'takeaway' then coalesce(p_takeaway, p_base)
           when 'delivery' then coalesce(p_delivery, p_base)
           else p_base
         end
$$;

-- Same as before, but each line is priced for the order's channel.
create or replace function app.store_order(o public.orders, p_items jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ins boolean;
begin
  insert into public.orders
    (id, tenant_id, branch_id, session_id, channel, pay_timing, status,
     placed_by, customer_ref, device_id, note, client_created_at)
  values
    (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
     coalesce(o.pay_timing, 'after'), 'open',
     o.placed_by, left(o.customer_ref, 64), left(o.device_id, 64), left(o.note, 500),
     least(coalesce(o.client_created_at, now()), now()))
  on conflict (id) do nothing;
  ins := found;

  -- A replayed order keeps the items it was first stored with.
  if ins then
    insert into public.order_items
      (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price,
       buffet_included, station_key, modifiers, note, status)
    select i.id, o.tenant_id, o.branch_id, o.id, i.menu_item_id,
           coalesce(m.name, i.name) || case when mods.label <> '' then ' · ' || mods.label else '' end,
           i.qty,
           -- Add-ons are charged even on buffet-included items.
           case when inc.included then 0
                else coalesce(app.channel_price(o.channel, m.price, m.takeaway_price, m.delivery_price), i.unit_price) end
           + mods.delta,
           inc.included,
           coalesce(m.station_key, i.station_key),
           mods.snapshot,
           left(i.note, 200),
           'pending'
      from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
      left join public.branch_menu m
             on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
      -- Buffet inclusion is decided by the table's package, not by the device.
      cross join lateral (
        select exists (
          select 1 from public.table_sessions s
            join public.buffet_package_items bpi on bpi.package_id = s.buffet_package_id
           where s.id = o.session_id and bpi.menu_item_id = i.menu_item_id
        ) as included
      ) inc
      -- Choices are ids only; names and prices come from the menu.
      cross join lateral app.resolve_modifiers(o.tenant_id, i.menu_item_id, coalesce(m.name, i.name, 'เมนู'), i.modifiers) mods
    on conflict (id) do nothing;
  end if;
  return ins;
end $$;
