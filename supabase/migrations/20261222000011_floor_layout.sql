-- =============================================================================
-- Virtual floor plan: the shop drawn to scale.
--
--  * floor_areas: a room or floor (ชั้น 1, ระเบียง), width × height in cm.
--  * floor_elements: what's drawn in it — named zones (coloured regions) and
--    fixed features (walls, doors, counter, kitchen, ...). Positions in cm;
--    x/y is the centre, rotation in degrees.
--  * dining_tables.area_id + layout {x, y, w, h, rotation, shape}: where a table
--    stands. Tables without an area still work (listed as "not placed").
--
-- The editor saves a whole area at once through save_floor_area, with the
-- version it started from: a second editor can't silently overwrite the first.
-- A table's zone is derived on save from the zone it stands in.
-- =============================================================================

create type public.floor_element_kind as enum
  ('zone', 'wall', 'door', 'window', 'counter', 'kitchen', 'bar', 'restroom', 'stairs', 'plant', 'label');

create table public.floor_areas (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  branch_id  uuid not null,
  name       text not null check (length(trim(name)) between 1 and 60),
  width_cm   int  not null check (width_cm between 200 and 20000),
  height_cm  int  not null check (height_cm between 200 and 20000),
  sort       int  not null default 0,
  version    int  not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name),
  unique (id, branch_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create trigger floor_areas_touch before update on public.floor_areas
  for each row execute function app.touch_updated_at();

create table public.floor_elements (
  id        uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  area_id   uuid not null,
  kind      public.floor_element_kind not null,
  label     text check (length(label) <= 60),
  color     text check (color ~ '^#[0-9a-f]{6}$'),
  x         int  not null,
  y         int  not null,
  w         int  not null check (w between 5 and 20000),
  h         int  not null check (h between 5 and 20000),
  rotation  int  not null default 0 check (rotation between 0 and 359),
  sort      int  not null default 0,
  foreign key (area_id, branch_id) references public.floor_areas (id, branch_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.floor_elements (area_id);

alter table public.dining_tables add column area_id uuid;
-- Checked at the end of a save, so labels can be swapped (T1 <-> T2) in one go.
alter table public.dining_tables drop constraint dining_tables_branch_id_label_key,
  add constraint dining_tables_branch_id_label_key unique (branch_id, label) deferrable initially immediate;
alter table public.dining_tables
  add foreign key (area_id, branch_id) references public.floor_areas (id, branch_id) on delete set null (area_id);
create index on public.dining_tables (area_id);

alter table public.floor_areas enable row level security;
alter table public.floor_elements enable row level security;
create policy "read floor areas" on public.floor_areas for select to authenticated
  using (branch_id in (select app.my_branch_ids('table.read')));
create policy "read floor elements" on public.floor_elements for select to authenticated
  using (branch_id in (select app.my_branch_ids('table.read')));
revoke all on public.floor_areas, public.floor_elements from anon;
revoke insert, update, delete on public.floor_areas, public.floor_elements from authenticated;

create trigger audit after insert or update or delete on public.floor_areas
  for each row execute function app.audit();

create or replace function app.area_for_update(p_area uuid) returns public.floor_areas
language plpgsql security definer set search_path = '' as $$
declare a public.floor_areas;
begin
  select * into a from public.floor_areas where id = p_area for update;
  if not found or not app.can_at(a.tenant_id, a.branch_id, 'table.read') then
    raise exception 'ไม่พบผังพื้นที่นี้' using errcode = 'PT404';
  end if;
  if not app.can_at(a.tenant_id, a.branch_id, 'table.manage') then
    raise exception 'ไม่มีสิทธิ์แก้ผังร้าน' using errcode = '42501';
  end if;
  return a;
end $$;

create or replace function public.create_floor_area(p_branch uuid, p_name text, p_width int, p_height int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_id uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'table.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(v_tenant, p_branch, 'table.manage') then
    raise exception 'ไม่มีสิทธิ์แก้ผังร้าน' using errcode = '42501';
  end if;
  insert into public.floor_areas (tenant_id, branch_id, name, width_cm, height_cm, sort)
  values (v_tenant, p_branch, trim(p_name), p_width, p_height,
          (select coalesce(max(sort), -1) + 1 from public.floor_areas where branch_id = p_branch))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
exception when unique_violation then
  raise exception 'มีพื้นที่ชื่อนี้แล้ว' using errcode = 'P0001';
end $$;

-- Tables standing in it go back to "not placed".
create or replace function public.delete_floor_area(p_area uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.floor_areas;
begin
  a := app.area_for_update(p_area);
  update public.dining_tables set layout = '{}' where area_id = a.id;
  delete from public.floor_areas where id = a.id;
  return jsonb_build_object('id', a.id);
end $$;

-- Rotated-rectangle test: is point (px, py) inside element e?
create or replace function app.element_contains(e public.floor_elements, px numeric, py numeric) returns boolean
language sql immutable set search_path = '' as $$
  select abs((px - e.x) * cos(radians(e.rotation)) + (py - e.y) * sin(radians(e.rotation))) <= e.w / 2.0
     and abs(-(px - e.x) * sin(radians(e.rotation)) + (py - e.y) * cos(radians(e.rotation))) <= e.h / 2.0
$$;

/*
  Replace an area's drawing in one go.
    p_area_data: {"name", "width", "height"}
    p_elements:  [{"id"?, "kind", "label"?, "color"?, "x", "y", "w", "h", "rotation"}]
    p_tables:    [{"id", "label", "seats", "shape", "x", "y", "w", "h", "rotation"}]
                 an id not yet in the branch creates the table (client-made ids).
  Tables that were in this area and aren't listed go back to "not placed".
  Fails with PT409 when the area changed since p_version.
*/
create or replace function public.save_floor_area(
  p_area uuid, p_version int, p_area_data jsonb, p_elements jsonb, p_tables jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a       public.floor_areas;
  t       jsonb;
  v_id    uuid;
  v_w     int;
  v_h     int;
  v_count int;
begin
  a := app.area_for_update(p_area);
  set constraints public.dining_tables_branch_id_label_key deferred;
  if a.version <> p_version then
    raise exception 'มีคนแก้ผังนี้ไปก่อนแล้ว โหลดใหม่แล้วแก้อีกครั้ง' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_elements) <> 'array' or jsonb_typeof(p_tables) <> 'array'
     or jsonb_array_length(p_elements) > 500 or jsonb_array_length(p_tables) > 300 then
    raise exception 'ข้อมูลผังไม่ถูกต้อง' using errcode = 'P0001';
  end if;

  v_w := (p_area_data ->> 'width')::int;
  v_h := (p_area_data ->> 'height')::int;
  update public.floor_areas
     set name = trim(p_area_data ->> 'name'), width_cm = v_w, height_cm = v_h, version = version + 1
   where id = a.id
  returning * into a;

  -- Elements: replace them all; every centre must lie inside the area.
  delete from public.floor_elements where area_id = a.id;
  insert into public.floor_elements (id, tenant_id, branch_id, area_id, kind, label, color, x, y, w, h, rotation, sort)
  select coalesce((e ->> 'id')::uuid, gen_random_uuid()), a.tenant_id, a.branch_id, a.id,
         (e ->> 'kind')::public.floor_element_kind, nullif(trim(e ->> 'label'), ''), e ->> 'color',
         round((e ->> 'x')::numeric), round((e ->> 'y')::numeric), round((e ->> 'w')::numeric), round((e ->> 'h')::numeric),
         ((round((e ->> 'rotation')::numeric)::int % 360) + 360) % 360, ord
    from jsonb_array_elements(p_elements) with ordinality as x(e, ord);
  if exists (select 1 from public.floor_elements
              where area_id = a.id and (x not between 0 and v_w or y not between 0 and v_h)) then
    raise exception 'มีสิ่งของอยู่นอกขอบผัง' using errcode = 'P0001';
  end if;

  -- Tables in the area but no longer listed: not placed.
  update public.dining_tables d set area_id = null, layout = '{}'
   where d.area_id = a.id
     and d.id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_tables) x);

  for t in select * from jsonb_array_elements(p_tables) loop
    if (t ->> 'shape') not in ('rect', 'round', 'booth')
       or (t ->> 'x')::numeric not between 0 and v_w or (t ->> 'y')::numeric not between 0 and v_h
       or (t ->> 'w')::numeric not between 30 and 1000 or (t ->> 'h')::numeric not between 30 and 1000
       or coalesce((t ->> 'seats')::int, 0) not between 1 and 50
       or length(trim(coalesce(t ->> 'label', ''))) not between 1 and 20 then
      raise exception 'ข้อมูลโต๊ะ % ไม่ถูกต้อง', coalesce(t ->> 'label', '') using errcode = 'P0001';
    end if;
    v_id := (t ->> 'id')::uuid;
    if exists (select 1 from public.dining_tables where id = v_id and branch_id <> a.branch_id) then
      raise exception 'โต๊ะนี้อยู่สาขาอื่น' using errcode = 'P0001';
    end if;
    insert into public.dining_tables (id, tenant_id, branch_id, label, seats, area_id, layout)
    values (v_id, a.tenant_id, a.branch_id, trim(t ->> 'label'), (t ->> 'seats')::int, a.id, '{}')
    on conflict (id) do update
      set label = excluded.label, seats = excluded.seats, area_id = excluded.area_id, active = true;
    update public.dining_tables set layout = jsonb_build_object(
        'shape', t ->> 'shape',
        'x', round((t ->> 'x')::numeric), 'y', round((t ->> 'y')::numeric),
        'w', round((t ->> 'w')::numeric), 'h', round((t ->> 'h')::numeric),
        'rotation', ((round(coalesce((t ->> 'rotation')::numeric, 0))::int % 360) + 360) % 360)
     where id = v_id;
  end loop;

  -- Zone of each placed table: the smallest zone its centre stands in, else the area's name.
  update public.dining_tables d
     set zone = coalesce((
           select coalesce(e.label, a.name) from public.floor_elements e
            where e.area_id = a.id and e.kind = 'zone'
              and app.element_contains(e, (d.layout ->> 'x')::numeric, (d.layout ->> 'y')::numeric)
            order by e.w * e.h limit 1), a.name)
   where d.area_id = a.id;

  get diagnostics v_count = row_count;
  set constraints public.dining_tables_branch_id_label_key immediate;
  return jsonb_build_object('id', a.id, 'version', a.version, 'tables', v_count);
exception when unique_violation then
  raise exception 'ชื่อโต๊ะซ้ำกัน' using errcode = 'P0001';
end $$;

revoke execute on function public.create_floor_area, public.delete_floor_area, public.save_floor_area from public, anon;
grant execute on function public.create_floor_area, public.delete_floor_area, public.save_floor_area to authenticated;
revoke execute on function app.area_for_update, app.element_contains from public, anon, authenticated;

-- The floor screen gets the areas and each table's place.
create or replace function public.branch_floor(p_branch uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'branchName', (select b.name from public.branches b where b.id = p_branch),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'label', t.label, 'zone', t.zone, 'seats', t.seats,
               'areaId', t.area_id, 'layout', t.layout, 'qrToken', t.qr_token,
               'sessionId', (select st.session_id from public.table_session_tables st
                               join public.table_sessions s on s.id = st.session_id
                              where st.table_id = t.id and s.status <> 'closed' limit 1)
             ) order by t.zone nulls last, length(t.label), t.label)
        from public.dining_tables t where t.branch_id = p_branch and t.active
    ), '[]'),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'label', s.label, 'status', s.status,
               'guestsAdult', s.guests_adult, 'guestsChild', s.guests_child,
               'openedAt', s.opened_at, 'dueAt', s.due_at,
               'buffetPackageId', s.buffet_package_id,
               'buffetName', (select p.name from public.buffet_packages p where p.id = s.buffet_package_id),
               'tableIds', (select coalesce(jsonb_agg(st.table_id), '[]') from public.table_session_tables st where st.session_id = s.id),
               'itemCount', (select coalesce(sum(i.qty), 0) from public.orders o join public.order_items i on i.order_id = o.id
                              where o.session_id = s.id and i.status <> 'voided'),
               'readyCount', (select count(*) from public.orders o join public.order_items i on i.order_id = o.id
                               where o.session_id = s.id and i.status = 'ready'),
               'amount', (select coalesce(sum(i.qty * i.unit_price), 0) from public.orders o join public.order_items i on i.order_id = o.id
                           where o.session_id = s.id and i.status <> 'voided')
             ) order by s.opened_at)
        from public.table_sessions s where s.branch_id = p_branch and s.status <> 'closed'
    ), '[]'),
    'areas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'name', a.name, 'width', a.width_cm, 'height', a.height_cm, 'version', a.version,
               'elements', (select coalesce(jsonb_agg(jsonb_build_object(
                                'id', e.id, 'kind', e.kind, 'label', e.label, 'color', e.color,
                                'x', e.x, 'y', e.y, 'w', e.w, 'h', e.h, 'rotation', e.rotation)
                              order by e.kind = 'zone' desc, e.sort), '[]')
                              from public.floor_elements e where e.area_id = a.id)
             ) order by a.sort, a.name)
        from public.floor_areas a where a.branch_id = p_branch
    ), '[]'),
    'buffetPackages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'priceAdult', p.price_adult, 'priceChild', p.price_child,
               'durationMinutes', p.duration_minutes) order by p.name)
        from public.buffet_packages p
        join public.branches b on b.tenant_id = p.tenant_id
       where b.id = p_branch and p.active
    ), '[]')
  )
$$;
