-- "Sold out" at one branch, set by the people who find out first: cashiers, waiters, the kitchen.
-- It lives on the branch override row next to any branch price, which is never touched here.

-- available = false alone: sold out until someone brings it back. With a day: only on that business day
-- (the branch's calendar day, as in the day close), worked out whenever the menu is read, so nothing has to run.
alter table public.menu_item_branch_overrides add column sold_out_on date;
comment on column public.menu_item_branch_overrides.sold_out_on is
  'With available = false: sold out on this business day only. Ignored otherwise.';

create or replace view public.branch_menu with (security_invoker = true) as
select b.id as branch_id, mi.tenant_id, mi.id as menu_item_id, mi.category_id, mi.name, mi.description,
       mi.image_url, mi.attributes, mi.sort,
       coalesce(o.price, mi.price) as price,
       mi.active and not s.sold_out as available,
       coalesce(o.station_key, mi.station_key) as station_key,
       mi.image_path,
       coalesce(o.takeaway_price, mi.takeaway_price, o.price, mi.price) as takeaway_price,
       coalesce(o.delivery_price, mi.delivery_price, o.price, mi.price) as delivery_price,
       -- An item the brand has switched off is not "sold out": it is not on the menu at all.
       mi.active and s.sold_out as sold_out,
       case when mi.active and s.sold_out then o.sold_out_on end as sold_out_on
  from public.menu_items mi
  join public.branches b on b.tenant_id = mi.tenant_id
  left join public.menu_item_branch_overrides o on o.branch_id = b.id and o.menu_item_id = mi.id
  cross join lateral (
    select coalesce(not o.available, false)
           and (o.sold_out_on is null or o.sold_out_on >= (now() at time zone b.timezone)::date) as sold_out
  ) s;

-- Changes only availability. Whoever takes orders or cooks at the branch may do it, besides
-- those who hold menu.override (who can also change prices, through the table's own policy).
create function public.set_item_sold_out(p_branch uuid, p_item uuid, p_state text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  if p_state is null or p_state not in ('available', 'today', 'until_back') then
    raise exception 'unknown state' using errcode = '22023';
  end if;
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if not found or not (app.can_at(v_tenant, p_branch, 'order.write')
                       or app.can_at(v_tenant, p_branch, 'kitchen.update')
                       or app.can_at(v_tenant, p_branch, 'menu.override')) then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not exists (select 1 from public.menu_items where id = p_item and tenant_id = v_tenant and active) then
    raise exception 'ไม่พบเมนูนี้ กรุณาโหลดเมนูใหม่' using errcode = 'PT404';
  end if;

  if p_state = 'available' then
    update public.menu_item_branch_overrides set available = true, sold_out_on = null
     where branch_id = p_branch and menu_item_id = p_item and not available;
  else
    insert into public.menu_item_branch_overrides as o (tenant_id, branch_id, menu_item_id, available, sold_out_on)
    values (v_tenant, p_branch, p_item, false, case p_state when 'today' then app.branch_today(p_branch) end)
    on conflict (branch_id, menu_item_id) do update set available = false, sold_out_on = excluded.sold_out_on
      -- Tapping the same thing twice leaves one line in the audit log.
      where (o.available, o.sold_out_on) is distinct from (false, excluded.sold_out_on);
  end if;
  return p_state;
end $$;
revoke execute on function public.set_item_sold_out(uuid, uuid, text) from public, anon;
grant execute on function public.set_item_sold_out(uuid, uuid, text) to authenticated;

-- Refuse a new order with a sold-out item, by name, so staff (or the customer) know what to take out.
create function app.assert_not_sold_out(p_branch uuid, p_items jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_names text;
begin
  select string_agg(distinct m.name, ', ') into v_names
    from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) i
    join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = p_branch
   where m.sold_out;
  if v_names is not null then
    raise exception '% หมดแล้ว กรุณาเอาออกจากรายการแล้วส่งใหม่', v_names using errcode = 'P0001';
  end if;
end $$;
revoke execute on function app.assert_not_sold_out(uuid, jsonb) from public, anon, authenticated;

-- Unchanged but for the sold-out check.
CREATE OR REPLACE FUNCTION app.store_order(o orders, p_items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ins boolean;
  v_bad text;
begin
  -- Every item must be on this branch's menu: its price is the only one used.
  select coalesce(nullif(trim(i.name), ''), 'รายการ') into v_bad
    from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
    left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
   where m.menu_item_id is null
   limit 1;
  if found then
    raise exception '% ไม่มีในเมนูของสาขานี้ กรุณาโหลดเมนูใหม่', v_bad using errcode = 'P0001';
  end if;

  -- Only new orders: one already stored is acknowledged below, whatever has sold out since.
  if not exists (select 1 from public.orders where id = o.id) then
    perform app.assert_not_sold_out(o.branch_id, p_items);
  end if;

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
           m.name || case when mods.label <> '' then ' · ' || mods.label else '' end,
           i.qty,
           -- Add-ons are charged even on buffet-included items.
           case when inc.included then 0
                else app.channel_price(o.channel, m.price, m.takeaway_price, m.delivery_price) end
           + mods.delta,
           inc.included,
           m.station_key,
           mods.snapshot,
           left(i.note, 200),
           'pending'
      from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
      join public.branch_menu m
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
      cross join lateral app.resolve_modifiers(o.tenant_id, i.menu_item_id, m.name, i.modifiers) mods
    on conflict (id) do nothing;
    perform app.enqueue_kitchen_jobs(o.id);
  end if;
  return ins;
end $function$;

CREATE OR REPLACE FUNCTION public.qr_place_order(p_token uuid, p_order_id uuid, p_items jsonb, p_note text DEFAULT NULL::text, p_customer_ref text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c        record;
  existing public.orders;
  o        public.orders;
  n_items  int := coalesce(jsonb_array_length(p_items), 0);
  r        jsonb;
  n_new    int;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  -- Same order sent twice (retry after a timeout): answer, don't duplicate.
  select * into existing from public.orders where id = p_order_id;
  if found then
    if existing.session_id is distinct from c.session_id then
      raise exception 'order id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('orderId', existing.id, 'inserted', false);
  end if;

  if not c.qr_enabled then
    raise exception 'ร้านปิดการสั่งผ่าน QR' using errcode = 'P0001';
  end if;
  if c.session_status is distinct from 'open' then
    raise exception 'ยังไม่ได้เปิดโต๊ะ กรุณาเรียกพนักงาน' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or n_items < 1 or n_items > 30 then
    raise exception 'สั่งได้ 1-30 รายการต่อครั้ง' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders
       where session_id = c.session_id and channel = 'qr' and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'สั่งถี่เกินไป กรุณารอสักครู่' using errcode = 'P0001';
  end if;
  perform app.assert_not_sold_out(c.branch_id, p_items);
  if exists (
    select 1 from jsonb_populate_recordset(null::public.order_items, p_items) i
      left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = c.branch_id
     where i.id is null or i.qty is null or i.qty not between 1 and 20
        or m.menu_item_id is null or not m.available
  ) then
    raise exception 'บางเมนูหมดแล้ว กรุณาโหลดเมนูใหม่' using errcode = 'P0001';
  end if;

  -- Buffet dish limit per round (QR only: staff can always add from the POS).
  perform 1 from public.table_sessions where id = c.session_id for update;
  r := app.buffet_round(c.session_id, now());
  if r is not null then
    select coalesce(sum(i.qty), 0) into n_new
      from jsonb_populate_recordset(null::public.order_items, p_items) i
      join public.table_sessions s on s.id = c.session_id
      join public.buffet_package_items bpi on bpi.package_id = s.buffet_package_id and bpi.menu_item_id = i.menu_item_id;
    if n_new > (r ->> 'remaining')::int then
      raise exception 'บุฟเฟต์สั่งได้รอบละ % จาน รอบนี้เหลือ % จาน (รอบใหม่ % น.)',
        r ->> 'max', r ->> 'remaining', r ->> 'endsAtLocal' using errcode = 'P0001';
    end if;
  end if;

  o.id := p_order_id;
  o.tenant_id := c.tenant_id;
  o.branch_id := c.branch_id;
  o.session_id := c.session_id;
  o.channel := 'qr';
  o.pay_timing := 'after';
  o.customer_ref := p_customer_ref;
  o.device_id := 'qr';
  o.note := p_note;
  o.client_created_at := now();
  perform app.store_order(o, p_items);
  return jsonb_build_object('orderId', o.id, 'inserted', true);
end $function$;

-- Unchanged but for soldOutItems.
CREATE OR REPLACE FUNCTION public.qr_menu(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c record;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', tn.name, 'theme', tn.theme) from public.tenants tn where tn.id = c.tenant_id),
    'branch', (select jsonb_build_object('name', b.name, 'theme', b.theme) from public.branches b where b.id = c.branch_id),
    'table', c.table_label,
    'orderingOpen', c.qr_enabled and coalesce(c.session_status = 'open', false),
    'session', case when c.session_id is null then null else (
      select jsonb_build_object(
        'label', s.label, 'dueAt', s.due_at,
        'buffet', case when s.buffet_package_id is null then null else jsonb_build_object(
          'name', p.name,
          'round', app.buffet_round(s.id, now()),
          'includedItemIds', (select coalesce(jsonb_agg(bpi.menu_item_id), '[]')
                                from public.buffet_package_items bpi where bpi.package_id = p.id)) end)
        from public.table_sessions s left join public.buffet_packages p on p.id = s.buffet_package_id
       where s.id = c.session_id) end,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', mc.id, 'name', mc.name) order by mc.sort, mc.name)
        from public.menu_categories mc where mc.tenant_id = c.tenant_id and mc.active), '[]'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name,
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url, 'imagePath', m.image_path,
               'stationKey', m.station_key,
               'modifierGroupIds', (select coalesce(jsonb_agg(l.group_id order by l.sort), '[]')
                                      from public.menu_item_modifier_groups l
                                      join public.modifier_groups g on g.id = l.group_id and g.active
                                     where l.menu_item_id = m.menu_item_id)) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.available), '[]'),
    -- Kept apart from what can be ordered: the page lists them as sold out.
    'soldOutItems', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name,
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url, 'imagePath', m.image_path,
               'stationKey', m.station_key, 'modifierGroupIds', '[]'::jsonb) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.sold_out), '[]'),
    'modifierGroups', app.modifier_groups_json(c.tenant_id)
  );
end $function$;

-- Other devices at the branch reload their menu when this changes (RLS: menu.read in the shop).
alter publication supabase_realtime add table public.menu_item_branch_overrides;
