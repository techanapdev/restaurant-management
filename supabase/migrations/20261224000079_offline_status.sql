-- Working through a lost connection, and knowing what is up:
--  * a kitchen slip the POS printed itself while offline is not printed again by the bridge;
--  * screens in the shop say they are there, so a guest's phone can tell when nobody sees the order;
--  * a branch's connection status, and platform notices on the public status page.

-- ---------------------------------------------------------------------------
-- 1. Slips printed at the POS while the order could not be sent.
-- ---------------------------------------------------------------------------
alter table public.orders add column ticket_printed_at timestamptz;
comment on column public.orders.ticket_printed_at is
  'The POS printed the kitchen slip itself before the order reached the server; the bridge does not print it again.';

create or replace function app.store_order(o public.orders, p_items jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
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
     placed_by, customer_ref, device_id, note, client_created_at, delivery_app, delivery_ref, ticket_printed_at)
  values
    (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
     coalesce(o.pay_timing, 'after'), 'open',
     o.placed_by, left(o.customer_ref, 64), left(o.device_id, 64), left(o.note, 500),
     least(coalesce(o.client_created_at, now()), now()), v_app, case when v_app is not null then nullif(left(trim(o.delivery_ref), 40), '') end,
     case when o.ticket_printed_at is not null then least(o.ticket_printed_at, now()) end) -- least() skips nulls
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
    if o.ticket_printed_at is null then
      perform app.enqueue_kitchen_jobs(o.id);
    end if;
  end if;
  return ins;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Screens open in the shop.
-- ---------------------------------------------------------------------------
create table public.branch_screens (
  branch_id    uuid not null,
  tenant_id    uuid not null,
  screen       text not null check (screen in ('pos', 'floor', 'kitchen')),
  device_id    text not null check (char_length(device_id) between 1 and 64),
  last_seen_at timestamptz not null default now(),
  primary key (branch_id, screen, device_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
comment on table public.branch_screens is 'When each work screen of a branch last reached the server. Rows go after 7 days without use.';
alter table public.branch_screens enable row level security;
revoke all on public.branch_screens from anon, authenticated;

create function public.touch_branch_screen(p_branch uuid, p_screen text, p_device text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not (app.can_at(b.tenant_id, b.id, 'order.read') or app.can_at(b.tenant_id, b.id, 'kitchen.read')) then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  insert into public.branch_screens as s (branch_id, tenant_id, screen, device_id)
  values (b.id, b.tenant_id, p_screen, left(p_device, 64))
  on conflict (branch_id, screen, device_id) do update set last_seen_at = now()
   where s.last_seen_at < now() - interval '20 seconds';
  delete from public.branch_screens where branch_id = b.id and last_seen_at < now() - interval '7 days';
end $$;

-- The shop was working today, but nothing in it has reached the server for a few minutes.
-- A branch that never had a screen or a bridge open is simply unknown: not unreachable.
create function app.branch_unreachable(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(max(seen) between now() - interval '12 hours' and now() - interval '4 minutes', false)
    from (select last_seen_at as seen from public.branch_screens where branch_id = p_branch
          union all
          select last_seen_at from public.print_bridges where branch_id = p_branch and revoked_at is null) x
$$;

-- For the guest's page, next to the menu it already loads.
create function public.qr_shop_unreachable(p_token uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.branch_unreachable(c.branch_id) from app.qr_context(p_token) c), false)
$$;

create function public.branch_connection_status(p_branch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_settings(p_branch);
begin
  return jsonb_build_object(
    'now', now(),
    'screens', coalesce((select jsonb_agg(jsonb_build_object('screen', s.screen, 'deviceId', s.device_id, 'lastSeenAt', s.last_seen_at)
                                          order by s.last_seen_at desc)
                           from public.branch_screens s where s.branch_id = b.id and s.last_seen_at > now() - interval '24 hours'), '[]'),
    'bridges', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'lastSeenAt', p.last_seen_at) order by p.created_at)
                           from public.print_bridges p where p.branch_id = b.id and p.revoked_at is null), '[]'),
    'printsWaiting', (select count(*) from public.print_jobs j
                       where j.branch_id = b.id and j.status in ('queued', 'printing') and j.acknowledged_at is null
                         and j.queued_at > now() - interval '1 day' and j.created_at < now() - interval '1 minute'),
    'printsFailed', (select count(*) from public.print_jobs j
                      where j.branch_id = b.id and j.status = 'failed' and j.acknowledged_at is null
                        and j.created_at > now() - interval '1 day'),
    'offlineOrders', (select count(*) from public.orders o
                       where o.branch_id = b.id and o.ticket_printed_at is not null and o.created_at > now() - interval '1 day'));
end $$;

-- ---------------------------------------------------------------------------
-- 3. Notices on the public status page, written by the platform.
-- ---------------------------------------------------------------------------
create table public.system_notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(trim(title)) between 3 and 120),
  detail      text not null default '' check (char_length(detail) <= 1000),
  severity    text not null check (severity in ('maintenance', 'degraded', 'outage')),
  started_at  timestamptz not null default now(),
  resolved_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  check (resolved_at is null or resolved_at >= started_at)
);
create index on public.system_notices (started_at desc);
create index on public.system_notices (created_by) where created_by is not null;
alter table public.system_notices enable row level security;
revoke all on public.system_notices from anon, authenticated;

create function public.save_system_notice(p_id uuid, p_title text, p_detail text, p_severity text, p_resolved boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.system_notices (title, detail, severity, resolved_at, created_by)
    values (trim(p_title), trim(coalesce(p_detail, '')), p_severity, case when p_resolved then now() end, auth.uid())
    returning id into v_id;
  else
    update public.system_notices
       set title = trim(p_title), detail = trim(coalesce(p_detail, '')), severity = p_severity, updated_at = now(),
           resolved_at = case when p_resolved then coalesce(resolved_at, now()) end
     where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'ไม่พบประกาศนี้' using errcode = 'PT404';
    end if;
  end if;
  return v_id;
end $$;

-- Anyone may read them: open ones, and what was closed in the last 30 days.
create function public.system_notices_public() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'detail', n.detail, 'severity', n.severity,
                                               'startedAt', n.started_at, 'resolvedAt', n.resolved_at)
                            order by n.resolved_at is not null, n.started_at desc), '[]')
    from (select * from public.system_notices
           where resolved_at is null or resolved_at > now() - interval '30 days'
           order by started_at desc limit 50) n
$$;

revoke all on function app.branch_unreachable(uuid) from public, anon, authenticated;
revoke all on function public.touch_branch_screen(uuid, text, text), public.branch_connection_status(uuid),
  public.save_system_notice(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.touch_branch_screen(uuid, text, text), public.branch_connection_status(uuid),
  public.save_system_notice(uuid, text, text, text, boolean) to authenticated;
revoke all on function public.qr_shop_unreachable(uuid), public.system_notices_public() from public;
grant execute on function public.qr_shop_unreachable(uuid), public.system_notices_public() to anon, authenticated;
