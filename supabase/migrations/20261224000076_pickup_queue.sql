-- Counter pickup: a queue number per counter order, calling it when the food is ready,
-- and a public screen that shows numbers only. Off until a branch turns it on.

create table public.pickup_tickets (
  order_id     uuid primary key,
  tenant_id    uuid not null,
  branch_id    uuid not null,
  /** The branch's own date: numbers start again at 1 every day. */
  day          date not null,
  number       int not null check (number > 0),
  state        text not null default 'preparing' check (state in ('preparing', 'called', 'collected', 'cancelled')),
  /** Goes up with every call, so a screen knows to sound again. */
  calls        int not null default 0,
  called_at    timestamptz,
  collected_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (branch_id, day, number),
  foreign key (order_id, tenant_id) references public.orders (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index pickup_tickets_open on public.pickup_tickets (branch_id, created_at) where state in ('preparing', 'called');
alter table public.pickup_tickets enable row level security;
revoke all on public.pickup_tickets from anon, authenticated;
grant select on public.pickup_tickets to authenticated;
create policy "staff who see orders read" on public.pickup_tickets for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read')));
alter publication supabase_realtime add table public.pickup_tickets;

-- The customer screen's link. Nobody reads the table: settings go through branch_pickup().
create table public.pickup_displays (
  branch_id  uuid primary key,
  tenant_id  uuid not null,
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
alter table public.pickup_displays enable row level security;
revoke all on public.pickup_displays from anon, authenticated;

create function app.pickup_enabled(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select settings #>> '{pickup,enabled}' = 'true' from public.branches where id = p_branch), false)
$$;

/** 7 → "007"; past 999 as it is (lpad would cut it). */
create function app.queue_text(p_number int) returns text
language sql immutable set search_path = '' as $$
  select lpad(p_number::text, greatest(3, length(p_number::text)), '0')
$$;

-- Orders taken at the counter only. One uploaded long after it was taken (no internet) was
-- already given its #ref to call by, so it gets no number.
create function app.issue_pickup_number(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o     public.orders;
  v_day date;
  v_no  int;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.session_id is distinct from o.id or o.channel not in ('dine_in', 'takeaway')
     or o.client_created_at < now() - interval '30 minutes' or not app.pickup_enabled(o.branch_id) then
    return;
  end if;
  v_day := app.branch_today(o.branch_id);
  -- One number at a time per branch, held until the order is stored.
  perform pg_advisory_xact_lock(hashtextextended('pickup:' || o.branch_id, 0));
  select coalesce(max(number), 0) + 1 into v_no from public.pickup_tickets where branch_id = o.branch_id and day = v_day;
  insert into public.pickup_tickets (order_id, tenant_id, branch_id, day, number)
  values (o.id, o.tenant_id, o.branch_id, v_day, v_no);
  -- The floor plan, checkout and receipt all show the party's label.
  update public.table_sessions set label = 'คิว ' || app.queue_text(v_no) || ' · ' || label where id = o.id;
end $$;

-- The kitchen finishing the last dish calls the number; handing everything over closes it.
create function app.follow_order_items() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t       public.pickup_tickets;
  v_todo  int;
  v_ready int;
  v_done  int;
begin
  -- Locked first: two stations finishing at once would each still see the other's dish as not ready.
  select * into t from public.pickup_tickets where order_id = new.order_id for update;
  if not found or t.state not in ('preparing', 'called') then return null; end if;
  select count(*) filter (where status in ('pending', 'sent', 'preparing')), count(*) filter (where status = 'ready'),
         count(*) filter (where status = 'served')
    into v_todo, v_ready, v_done from public.order_items where order_id = new.order_id;
  if v_todo > 0 then return null; end if;
  if v_ready > 0 then
    update public.pickup_tickets set state = 'called', calls = calls + 1, called_at = now()
     where order_id = t.order_id and state = 'preparing';
  elsif v_done > 0 then
    update public.pickup_tickets set state = 'collected', collected_at = now() where order_id = t.order_id;
  else
    update public.pickup_tickets set state = 'cancelled' where order_id = t.order_id;
  end if;
  return null;
end $$;
create trigger order_items_pickup after update of status on public.order_items
  for each row when (new.status is distinct from old.status and new.status in ('ready', 'served', 'voided'))
  execute function app.follow_order_items();

/** Call (again) or hand over. Also for shops with paper kitchen tickets, where nobody marks dishes ready. */
create function public.pickup_action(p_order uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.pickup_tickets;
begin
  select * into t from public.pickup_tickets where order_id = p_order;
  if not found or not (app.can_at(t.tenant_id, t.branch_id, 'order.write') or app.can_at(t.tenant_id, t.branch_id, 'kitchen.update')) then
    raise exception 'ไม่พบคิวนี้' using errcode = 'PT404';
  end if;
  select * into t from public.pickup_tickets where order_id = p_order for update;
  if t.state = 'cancelled' then
    raise exception 'ออร์เดอร์นี้ถูกยกเลิกแล้ว' using errcode = 'PT409';
  end if;
  if p_action = 'call' then
    -- Two people tapping together is one call.
    if t.state <> 'called' or t.called_at < now() - interval '2 seconds' then
      update public.pickup_tickets set state = 'called', calls = calls + 1, called_at = now(), collected_at = null
       where order_id = p_order returning * into t;
    end if;
  elsif p_action = 'collect' then
    if t.state <> 'collected' then
      update public.pickup_tickets set state = 'collected', collected_at = now() where order_id = p_order returning * into t;
      -- Dishes waiting on the counter went with it.
      update public.order_items set status = 'served' where order_id = p_order and status = 'ready';
    end if;
  else
    raise exception 'ไม่รู้จักคำสั่งนี้' using errcode = 'P0001';
  end if;
  return jsonb_build_object('orderId', t.order_id, 'number', app.queue_text(t.number), 'state', t.state);
end $$;

create function app.branch_for_settings(p_branch uuid) returns public.branches
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.id, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่าสาขานี้' using errcode = 'PT403';
  end if;
  return b;
end $$;

create function public.branch_pickup(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.branch_for_settings(p_branch);
  return jsonb_build_object('enabled', app.pickup_enabled(p_branch),
                            'token', (select token from public.pickup_displays where branch_id = p_branch));
end $$;

create function public.set_branch_pickup(p_branch uuid, p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_settings(p_branch);
begin
  if p_enabled is null then
    raise exception 'เลือกว่าจะเปิดหรือปิด' using errcode = 'P0001';
  end if;
  update public.branches set settings = coalesce(settings, '{}') || jsonb_build_object('pickup', jsonb_build_object('enabled', p_enabled))
   where id = b.id;
  if p_enabled then
    insert into public.pickup_displays (branch_id, tenant_id) values (b.id, b.tenant_id) on conflict (branch_id) do nothing;
  end if;
  return public.branch_pickup(b.id);
end $$;

/** A new link for the screen; the old one stops working. */
create function public.rotate_pickup_display(p_branch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_settings(p_branch);
begin
  update public.pickup_displays set token = gen_random_uuid() where branch_id = b.id;
  if not found then
    raise exception 'เปิดใช้เรียกคิวก่อน' using errcode = 'P0001';
  end if;
  return public.branch_pickup(b.id);
end $$;

/** Public, by link: numbers only. Nothing about who ordered or what. */
create function public.pickup_display(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
  t public.tenants;
begin
  select br.* into b from public.pickup_displays d join public.branches br on br.id = d.branch_id
   where d.token = p_token and br.active;
  if found then
    select * into t from public.tenants where id = b.tenant_id and status in ('trial', 'active');
  end if;
  if t.id is null then
    raise exception 'ไม่พบจอเรียกคิวนี้ หรือลิงก์ถูกเปลี่ยนแล้ว' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'shop', t.name, 'branch', b.name, 'enabled', app.pickup_enabled(b.id),
    -- Newest call first; a number nobody closed leaves the screen by itself.
    'called', coalesce((
      select jsonb_agg(jsonb_build_object('number', app.queue_text(q.number), 'call', q.mark) order by q.called_at desc)
        from (select number, called_at, md5(order_id::text || calls) as mark from public.pickup_tickets
               where branch_id = b.id and state = 'called' and called_at > now() - interval '15 minutes'
               order by called_at desc limit 12) q), '[]'),
    'preparing', coalesce((
      select jsonb_agg(app.queue_text(q.number) order by q.created_at)
        from (select number, created_at from public.pickup_tickets
               where branch_id = b.id and state = 'preparing' and created_at > now() - interval '2 hours'
               order by created_at limit 24) q), '[]'));
end $$;

CREATE OR REPLACE FUNCTION app.store_order(o orders, p_items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ins boolean;
  v_bad text;
  v_app text := case when o.channel = 'delivery' and app.has_feature(o.tenant_id, 'delivery_apps') then o.delivery_app end;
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
     placed_by, customer_ref, device_id, note, client_created_at, delivery_app, delivery_ref)
  values
    (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
     coalesce(o.pay_timing, 'after'), 'open',
     o.placed_by, left(o.customer_ref, 64), left(o.device_id, 64), left(o.note, 500),
     least(coalesce(o.client_created_at, now()), now()), v_app, case when v_app is not null then nullif(left(trim(o.delivery_ref), 40), '') end)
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
    -- An order of its own is known by the app's number, on the floor plan and the bill.
    if v_app is not null and o.session_id = o.id then
      update public.table_sessions set label = app.delivery_app_name(v_app) || ' ' || coalesce(nullif(left(trim(o.delivery_ref), 40), ''), split_part(label, ' ', 2)) where id = o.id;
    end if;
    perform app.use_stock(o.id);
    perform app.issue_pickup_number(o.id); -- before the kitchen ticket, which prints it
    perform app.enqueue_kitchen_jobs(o.id);
  end if;
  return ins;
end $function$;

CREATE OR REPLACE FUNCTION app.enqueue_kitchen_jobs(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o       public.orders;
  v_where text;
  v_first text;
begin
  select * into o from public.orders where id = p_order;
  if not found or not app.has_print_bridge(o.branch_id) then return; end if;

  -- "โต๊ะ T1" for a table; the counter label without its "#ref" (the ticket prints the ref itself).
  select coalesce(
           (select 'โต๊ะ ' || s.label from public.table_sessions s
             where s.id = o.session_id and exists (select 1 from public.table_session_tables t where t.session_id = s.id)),
           app.delivery_app_name(o.delivery_app) || coalesce(' ' || o.delivery_ref, ''),
           split_part(app.counter_label(o.channel, o.id), ' #', 1))
    into v_where;
  v_where := coalesce((select 'คิว ' || app.queue_text(p.number) || ' · ' from public.pickup_tickets p where p.order_id = o.id), '') || v_where;
  select key into v_first from public.kitchen_stations where branch_id = o.branch_id order by name, key limit 1;

  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, order_id)
  select o.tenant_id, o.branch_id, 'kitchen',
         st.printer || jsonb_build_object('name', st.name, 'key', st.id),
         jsonb_build_object(
           'station', st.name,
           'where', v_where,
           'orderRef', upper(right(replace(o.id::text, '-', ''), 4)),
           'at', o.created_at,
           'note', o.note,
           'items', jsonb_agg(jsonb_build_object('qty', i.qty, 'name', i.name, 'note', i.note) order by i.created_at, i.id)),
         o.id
    from public.order_items i
    join public.kitchen_stations st
      on st.branch_id = o.branch_id and st.key = coalesce(
           (select k.key from public.kitchen_stations k where k.branch_id = o.branch_id and k.key = i.station_key), v_first)
   where i.order_id = o.id and st.output in ('printer', 'both') and st.printer ->> 'host' is not null
   group by st.id, st.name, st.printer;
end $function$;

-- Internal helpers: definer functions call them, clients never do.
revoke all on function app.pickup_enabled(uuid), app.queue_text(int), app.issue_pickup_number(uuid), app.follow_order_items(),
  app.branch_for_settings(uuid) from public, anon;
revoke all on function public.pickup_action(uuid, text), public.branch_pickup(uuid), public.set_branch_pickup(uuid, boolean),
  public.rotate_pickup_display(uuid), public.pickup_display(uuid) from public, anon;
grant execute on function public.pickup_action(uuid, text), public.branch_pickup(uuid), public.set_branch_pickup(uuid, boolean),
  public.rotate_pickup_display(uuid) to authenticated;
grant execute on function public.pickup_display(uuid) to anon, authenticated;
