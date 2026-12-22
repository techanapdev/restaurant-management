-- =============================================================================
-- One trusted write path for orders.
--  * sync_orders becomes SECURITY DEFINER with explicit permission checks, so
--    clients can no longer insert orders/items directly.
--  * Prices, names and stations of menu items come from the branch menu on the
--    server; the device's copy is only used for open (non-menu) items.
--    Buffet-included (price 0) is decided from the table's package.
--  * placed_by is always the caller (cannot be spoofed).
--  * Kitchen status changes follow a fixed lifecycle (mirrors
--    packages/restaurant/src/kitchen.ts ITEM_TRANSITIONS).
-- =============================================================================

create or replace function public.sync_orders(p_batch jsonb)
returns table (order_id uuid, inserted boolean)
language plpgsql security definer set search_path = '' as $$
declare
  e   jsonb;
  o   public.orders;
  ins boolean;
begin
  if jsonb_typeof(p_batch) <> 'array' or jsonb_array_length(p_batch) > 100 then
    raise exception 'batch must be an array of at most 100 orders' using errcode = '22023';
  end if;

  for e in select * from jsonb_array_elements(p_batch) loop
    o := jsonb_populate_record(null::public.orders, e -> 'order');

    if o.id is null or o.tenant_id is null or o.branch_id is null or o.channel is null then
      raise exception 'order needs id, tenant_id, branch_id and channel' using errcode = '22023';
    end if;
    if not app.can_at(o.tenant_id, o.branch_id, 'order.write') then
      raise exception 'not allowed to take orders at this branch' using errcode = '42501';
    end if;
    if o.session_id is not null and not exists (
      select 1 from public.table_sessions s
       where s.id = o.session_id and s.branch_id = o.branch_id and s.status <> 'closed'
    ) then
      raise exception 'table session is not open at this branch' using errcode = 'P0001';
    end if;

    insert into public.orders
      (id, tenant_id, branch_id, session_id, channel, pay_timing, status,
       placed_by, customer_ref, device_id, note, client_created_at)
    values
      (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
       coalesce(o.pay_timing, 'after'), 'open',
       auth.uid(), o.customer_ref, left(o.device_id, 64), left(o.note, 500),
       least(coalesce(o.client_created_at, now()), now()))
    on conflict (id) do nothing;
    ins := found;

    -- A replayed order keeps the items it was first stored with.
    if ins then
      insert into public.order_items
        (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price,
         buffet_included, station_key, modifiers, note, status)
      select i.id, o.tenant_id, o.branch_id, o.id, i.menu_item_id,
             coalesce(m.name, i.name),
             i.qty,
             case when inc.included then 0 else coalesce(m.price, i.unit_price) end,
             inc.included,
             coalesce(m.station_key, i.station_key),
             coalesce(i.modifiers, '[]'),
             left(i.note, 200),
             'pending'
        from jsonb_populate_recordset(null::public.order_items, coalesce(e -> 'items', '[]')) as i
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
      on conflict (id) do nothing;
    end if;

    order_id := o.id;
    inserted := ins;
    return next;
  end loop;
end $$;

revoke insert on public.orders, public.order_items from authenticated;

-- Kitchen lifecycle: pending -> sent -> preparing -> ready -> served; void from
-- any state before served. Replaces the void-only check from migration 0003.
create or replace function app.check_order_item_void() returns trigger
language plpgsql set search_path = '' as $$
declare
  allowed boolean;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  allowed := case old.status
    when 'pending'   then new.status in ('sent', 'preparing', 'voided')
    when 'sent'      then new.status in ('preparing', 'ready', 'voided')
    when 'preparing' then new.status in ('ready', 'voided')
    when 'ready'     then new.status in ('served', 'preparing', 'voided')
    else false
  end;
  if not allowed then
    raise exception 'cannot move an item from % to %', old.status, new.status using errcode = 'P0001';
  end if;

  if new.status = 'voided' then
    if app.is_client_write() and not app.can_at(new.tenant_id, new.branch_id, 'order.void') then
      raise exception 'voiding items needs order.void' using errcode = '42501';
    end if;
    new.voided_by := auth.uid();
  end if;
  new.status_at := now();
  return new;
end $$;

-- Only status/void fields may change after an item is placed.
revoke update on public.order_items from authenticated;
grant update (status, void_reason) on public.order_items to authenticated;
