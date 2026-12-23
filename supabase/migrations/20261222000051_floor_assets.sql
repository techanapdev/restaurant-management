-- Things on the floor plan: more built-in kinds, and the shop's own.

alter type public.floor_element_kind add value if not exists 'cashier';
alter type public.floor_element_kind add value if not exists 'buffet';
alter type public.floor_element_kind add value if not exists 'sofa';
alter type public.floor_element_kind add value if not exists 'pillar';
alter type public.floor_element_kind add value if not exists 'fridge';
alter type public.floor_element_kind add value if not exists 'sink';
alter type public.floor_element_kind add value if not exists 'screen';
alter type public.floor_element_kind add value if not exists 'custom';

-- A shop's own model: a shape in its real size with a colour, an icon, or a picture seen from
-- above. Shared by all its branches. Removed ones are kept (inactive) while plans still show them.
create table public.floor_assets (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 40),
  shape      text not null default 'rect' check (shape in ('rect', 'round')),
  icon       text check (icon ~ '^[a-z-]{1,30}$'),
  color      text not null default '#e4e9e5' check (color ~ '^#[0-9a-f]{6}$'),
  width_cm   int  not null check (width_cm between 10 and 2000),
  height_cm  int  not null check (height_cm between 10 and 2000),
  image_path text check (image_path ~ ('^' || tenant_id::text || '/floor-assets/[A-Za-z0-9._-]{1,80}$')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);
create index on public.floor_assets (tenant_id);

alter table public.floor_assets enable row level security;
revoke all on public.floor_assets from anon;
revoke all on public.floor_assets from authenticated;
grant select on public.floor_assets to authenticated;
grant insert (tenant_id, name, shape, icon, color, width_cm, height_cm, image_path) on public.floor_assets to authenticated;
grant update (name, shape, icon, color, width_cm, height_cm, image_path, active) on public.floor_assets to authenticated;
create policy "read floor assets" on public.floor_assets for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('table.read')));
create policy "add floor assets" on public.floor_assets for insert to authenticated
  with check (tenant_id in (select app.my_tenant_ids('table.manage')));
create policy "change floor assets" on public.floor_assets for update to authenticated
  using (tenant_id in (select app.my_tenant_ids('table.manage')))
  with check (tenant_id in (select app.my_tenant_ids('table.manage')));
create trigger audit after insert or update or delete on public.floor_assets
  for each row execute function app.audit();

-- The library stays a size the palette can show.
create or replace function app.limit_floor_assets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('floor_assets:' || new.tenant_id::text, 0));
  if (select count(*) from public.floor_assets where tenant_id = new.tenant_id and active) >= 100 then
    raise exception 'เพิ่มของในผังเองได้ไม่เกิน 100 แบบ' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger limit_floor_assets before insert on public.floor_assets
  for each row execute function app.limit_floor_assets();
revoke execute on function app.limit_floor_assets() from public, anon, authenticated;

-- Pictures: <tenant>/floor-assets/<file> in the public menu-images bucket, by whoever draws plans.
create policy "floor asset images: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-images' and split_part(name, '/', 2) = 'floor-assets'
              and app.path_uuid(name, 1) in (select app.my_tenant_ids('table.manage')));

alter table public.floor_elements add column asset_id uuid;
alter table public.floor_elements
  add foreign key (asset_id, tenant_id) references public.floor_assets (id, tenant_id),
  -- As text: a value added to an enum can't be used in the transaction that adds it.
  add constraint floor_elements_asset check ((kind::text = 'custom') = (asset_id is not null));
create index on public.floor_elements (asset_id) where asset_id is not null;

-- As before, plus the asset of each element; a removed table is not brought back by an old drawing.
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
  insert into public.floor_elements (id, tenant_id, branch_id, area_id, kind, asset_id, label, color, x, y, w, h, rotation, sort)
  select coalesce((e ->> 'id')::uuid, gen_random_uuid()), a.tenant_id, a.branch_id, a.id,
         (e ->> 'kind')::public.floor_element_kind, (e ->> 'assetId')::uuid, nullif(trim(e ->> 'label'), ''), e ->> 'color',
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
    if exists (select 1 from public.dining_tables where id = v_id and not active) then
      raise exception 'โต๊ะ % ถูกลบไปแล้ว เอาออกจากผังก่อนบันทึก', t ->> 'label' using errcode = 'P0001';
    end if;
    insert into public.dining_tables (id, tenant_id, branch_id, label, seats, area_id, layout)
    values (v_id, a.tenant_id, a.branch_id, trim(t ->> 'label'), (t ->> 'seats')::int, a.id, '{}')
    on conflict (id) do update
      set label = excluded.label, seats = excluded.seats, area_id = excluded.area_id;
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
exception
  when unique_violation then
    raise exception 'ชื่อโต๊ะซ้ำกัน' using errcode = 'P0001';
  when foreign_key_violation then
    raise exception 'ไม่พบของที่ร้านเพิ่มเองบางชิ้น โหลดผังใหม่แล้วลองอีกครั้ง' using errcode = 'P0001';
end $$;

-- As before, plus the shop's own assets.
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
                                'id', e.id, 'kind', e.kind, 'assetId', e.asset_id, 'label', e.label, 'color', e.color,
                                'x', e.x, 'y', e.y, 'w', e.w, 'h', e.h, 'rotation', e.rotation)
                              order by e.kind = 'zone' desc, e.sort), '[]')
                              from public.floor_elements e where e.area_id = a.id)
             ) order by a.sort, a.name)
        from public.floor_areas a where a.branch_id = p_branch
    ), '[]'),
    'assets', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', fa.id, 'name', fa.name, 'shape', fa.shape, 'icon', fa.icon, 'color', fa.color,
               'w', fa.width_cm, 'h', fa.height_cm, 'imagePath', fa.image_path, 'active', fa.active) order by fa.created_at)
        from public.floor_assets fa join public.branches b on b.tenant_id = fa.tenant_id where b.id = p_branch
    ), '[]'),
    'buffetPackages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'priceAdult', hp.adult, 'priceChild', hp.child, 'weekend', hp.weekend,
               'durationMinutes', p.duration_minutes) order by p.name)
        from public.buffet_packages p
        join public.branches b on b.tenant_id = p.tenant_id
        cross join lateral app.buffet_head_prices(p.id, p_branch, now()) hp
       where b.id = p_branch and p.active
    ), '[]')
  )
$$;
