-- Menu modifiers (requirement-form item 4): sweetness, spice level,
-- toppings with a price, etc.
--
-- A modifier group (with its options) belongs to the brand and is reused on
-- many items. Each group says how many options to pick (min..max; min 1 =
-- required). Devices send only the chosen option ids; the database checks
-- them against the item's groups, adds the options' prices to the line, and
-- stores a snapshot. The item name stored on the order includes the choices
-- ("ชาไทยเย็น · หวานน้อย"), so kitchen screens, tickets, bills and receipts
-- show them without further changes.

create table public.modifier_groups (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  min_select int  not null default 0 check (min_select between 0 and 10),
  max_select int  not null default 1 check (max_select between 1 and 20),
  sort       int  not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  check (max_select >= min_select)
);
create index on public.modifier_groups (tenant_id);

create table public.modifier_options (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  group_id    uuid not null,
  name        text not null check (length(trim(name)) between 1 and 60),
  price_delta numeric(12, 2) not null default 0 check (price_delta between 0 and 100000),
  sort        int not null default 0,
  active      boolean not null default true,
  unique (id, tenant_id),
  foreign key (group_id, tenant_id) references public.modifier_groups (id, tenant_id) on delete cascade
);
create index on public.modifier_options (group_id);

create table public.menu_item_modifier_groups (
  tenant_id    uuid not null,
  menu_item_id uuid not null,
  group_id     uuid not null,
  sort         int not null default 0,
  primary key (menu_item_id, group_id),
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete cascade,
  foreign key (group_id, tenant_id) references public.modifier_groups (id, tenant_id) on delete cascade
);
create index on public.menu_item_modifier_groups (group_id);

alter table public.modifier_groups           enable row level security;
alter table public.modifier_options          enable row level security;
alter table public.menu_item_modifier_groups enable row level security;
do $$
declare t text;
begin
  foreach t in array array['modifier_groups', 'modifier_options', 'menu_item_modifier_groups'] loop
    execute format('create policy "read brand data" on public.%I for select to authenticated
                      using (tenant_id in (select app.my_tenant_ids(''menu.read'')))', t);
    execute format('revoke insert, update, delete on public.%I from authenticated, anon', t);
  end loop;
end $$;

-- Active groups of a brand with their active options (for menus).
create or replace function app.modifier_groups_json(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'name', g.name, 'minSelect', g.min_select, 'maxSelect', g.max_select,
           'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'price', o.price_delta)
                                                 order by o.sort, o.name), '[]')
                         from public.modifier_options o where o.group_id = g.id and o.active))
           order by g.sort, g.name), '[]')
    from public.modifier_groups g where g.tenant_id = p_tenant and g.active
$$;

-- Check a line's chosen options against its item's groups.
-- p_choice: array of option ids (strings), or objects with "optionId".
create or replace function app.resolve_modifiers(
  p_tenant uuid, p_item uuid, p_item_name text, p_choice jsonb,
  out snapshot jsonb, out delta numeric, out label text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  ids    uuid[];
  n_ok   int;
  bad    text;
begin
  if p_choice is null or jsonb_typeof(p_choice) <> 'array' then
    p_choice := '[]';
  end if;
  if jsonb_array_length(p_choice) > 20 then
    raise exception 'เลือกตัวเลือกได้ไม่เกิน 20 อย่างต่อรายการ';
  end if;
  select coalesce(array_agg(distinct v), '{}') into ids
    from (select case jsonb_typeof(e) when 'string' then (e #>> '{}')::uuid
                                      when 'object' then (e ->> 'optionId')::uuid end v
            from jsonb_array_elements(p_choice) e) x
   where v is not null;

  -- Every chosen option is active, in an active group linked to this item.
  select count(*) into n_ok
    from public.modifier_options o
    join public.modifier_groups g on g.id = o.group_id and g.active
    join public.menu_item_modifier_groups l on l.group_id = g.id and l.menu_item_id = p_item
   where o.id = any(ids) and o.active and o.tenant_id = p_tenant;
  if n_ok <> cardinality(ids) then
    raise exception '%: ตัวเลือกบางอย่างไม่มีแล้ว กรุณาเลือกใหม่', p_item_name;
  end if;

  -- Each of the item's groups has between min and max choices.
  select g.name || case when g.min_select = g.max_select then ' ' || g.min_select || ' อย่าง'
                        else ' ' || g.min_select || '-' || g.max_select || ' อย่าง' end into bad
    from public.menu_item_modifier_groups l
    join public.modifier_groups g on g.id = l.group_id and g.active
   where l.menu_item_id = p_item
     and (select count(*) from public.modifier_options o where o.group_id = g.id and o.id = any(ids))
         not between g.min_select and g.max_select
   order by l.sort limit 1;
  if bad is not null then
    raise exception '%: เลือก%', p_item_name, bad;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('groupId', g.id, 'group', g.name, 'optionId', o.id,
                                               'name', o.name, 'price', o.price_delta)
                            order by l.sort, g.name, o.sort, o.name), '[]'),
         coalesce(sum(o.price_delta), 0),
         coalesce(string_agg(o.name, ', ' order by l.sort, g.name, o.sort, o.name), '')
    into snapshot, delta, label
    from public.modifier_options o
    join public.modifier_groups g on g.id = o.group_id
    join public.menu_item_modifier_groups l on l.group_id = g.id and l.menu_item_id = p_item
   where o.id = any(ids);
end $$;

revoke execute on function app.modifier_groups_json, app.resolve_modifiers from public, anon, authenticated;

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
           case when inc.included then 0 else coalesce(m.price, i.unit_price) end + mods.delta,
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

create or replace function public.qr_menu(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    'modifierGroups', app.modifier_groups_json(c.tenant_id)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Editing (brand menu.write): one call saves a group, its options and the
-- items that use it. Options left out are switched off, not deleted, so old
-- orders' snapshots still make sense.
-- -----------------------------------------------------------------------------
create or replace function public.save_modifier_group(p_tenant uuid, p_group jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id   uuid := nullif(p_group ->> 'id', '')::uuid;
  opt    jsonb;
  kept   uuid[] := '{}';
  v_opt  uuid;
  n      int := 0;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('menu.write')) then
    raise exception 'ไม่มีสิทธิ์แก้เมนู' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_group -> 'options') <> 'array' or jsonb_array_length(p_group -> 'options') not between 1 and 30 then
    raise exception 'กลุ่มตัวเลือกต้องมี 1-30 ตัวเลือก';
  end if;

  if v_id is null then
    insert into public.modifier_groups (tenant_id, name, min_select, max_select, sort)
    values (p_tenant, trim(p_group ->> 'name'), (p_group ->> 'minSelect')::int, (p_group ->> 'maxSelect')::int,
            coalesce((p_group ->> 'sort')::int, 0))
    returning id into v_id;
  else
    update public.modifier_groups
       set name = trim(p_group ->> 'name'), min_select = (p_group ->> 'minSelect')::int,
           max_select = (p_group ->> 'maxSelect')::int, active = true
     where id = v_id and tenant_id = p_tenant;
    if not found then
      raise exception 'ไม่พบกลุ่มตัวเลือก' using errcode = 'PT404';
    end if;
  end if;

  for opt in select * from jsonb_array_elements(p_group -> 'options') loop
    n := n + 1;
    v_opt := nullif(opt ->> 'id', '')::uuid;
    if v_opt is not null then
      update public.modifier_options
         set name = trim(opt ->> 'name'), price_delta = (opt ->> 'price')::numeric, sort = n, active = true
       where id = v_opt and group_id = v_id;
      if not found then
        v_opt := null;
      end if;
    end if;
    if v_opt is null then
      insert into public.modifier_options (tenant_id, group_id, name, price_delta, sort)
      values (p_tenant, v_id, trim(opt ->> 'name'), (opt ->> 'price')::numeric, n)
      returning id into v_opt;
    end if;
    kept := kept || v_opt;
  end loop;
  update public.modifier_options set active = false where group_id = v_id and not (id = any(kept));

  if (select max_select from public.modifier_groups where id = v_id) > n then
    raise exception 'เลือกได้สูงสุดเกินจำนวนตัวเลือกที่มี';
  end if;

  -- Items using this group: exactly the given list (of this brand's items).
  delete from public.menu_item_modifier_groups where group_id = v_id;
  insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id, sort)
  select p_tenant, mi.id, v_id, (select coalesce((p_group ->> 'sort')::int, 0))
    from public.menu_items mi
   where mi.tenant_id = p_tenant
     and mi.id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_group -> 'itemIds', '[]')) x);
  return v_id;
end $$;

create or replace function public.archive_modifier_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.modifier_groups where id = p_group;
  if v_tenant is null or v_tenant not in (select app.my_brand_tenant_ids('menu.write')) then
    raise exception 'ไม่พบกลุ่มตัวเลือก' using errcode = 'PT404';
  end if;
  update public.modifier_groups set active = false where id = p_group;
  delete from public.menu_item_modifier_groups where group_id = p_group;
end $$;

revoke execute on function public.save_modifier_group, public.archive_modifier_group from public, anon;
grant execute on function public.save_modifier_group, public.archive_modifier_group to authenticated;
