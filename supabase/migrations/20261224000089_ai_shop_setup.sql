-- "I want to open a kaprao shop": an AI app may prepare a whole start (kitchen stations, dishes, choices,
-- tables in the room) as one change that only the owner approves, and that can be taken back as one.

alter table public.ai_apps drop constraint ai_apps_scopes_check,
  add constraint ai_apps_scopes_check check (cardinality(scopes) > 0 and scopes <@ array['shop.read', 'menu.write', 'promo.write', 'setup.write'] and 'shop.read' = any (scopes));
alter table public.ai_changes drop constraint ai_changes_kind_check,
  add constraint ai_changes_kind_check check (kind in ('prices', 'on_menu', 'sold_out', 'add_dishes', 'promotion', 'stop_promotion', 'setup'));

-- What the shop has already, so nothing is prepared twice.
create function public.api_setup(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return jsonb_build_object(
    'dishes', (select count(*) from public.menu_items where tenant_id = k.tenant_id and active),
    'without_photo', (select count(*) from public.menu_items where tenant_id = k.tenant_id and active and coalesce(image_path, image_url) is null),
    'categories', coalesce((select jsonb_agg(name order by sort, name) from public.menu_categories where tenant_id = k.tenant_id and active), '[]'),
    'choices', coalesce((select jsonb_agg(name order by sort, name) from public.modifier_groups where tenant_id = k.tenant_id and active), '[]'),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name,
        'stations', coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'name', s.name) order by s.key) from public.kitchen_stations s where s.branch_id = b.id), '[]'),
        'rooms', coalesce((select jsonb_agg(a.name order by a.sort) from public.floor_areas a where a.branch_id = b.id), '[]'),
        'tables', coalesce((select jsonb_agg(t.label order by t.label) from public.dining_tables t where t.branch_id = b.id and t.active), '[]')) order by b.code)
      from public.branches b where b.tenant_id = k.tenant_id and b.active and (k.branch_id is null or b.id = k.branch_id)), '[]'));
end $$;

create function public.propose_shop_setup(p_hash text, p_branch uuid, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a      public.ai_apps := app.ai_app(p_hash, 'setup.write');
  c      public.ai_changes;
  v_name text := (select name from public.branches where id = p_branch and tenant_id = a.tenant_id and active);
  v_rows jsonb := '[]';
  v_bad  text;
begin
  if a.branch_id is not null then raise exception 'แอปนี้เชื่อมไว้แค่สาขาเดียว ตั้งร้านไม่ได้' using errcode = 'PT403'; end if;
  if v_name is null then raise exception 'ไม่พบสาขา' using errcode = 'PT404'; end if;
  if (select count(*) from public.ai_changes where app_id = a.id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'แอปเสนอการแก้ไขถี่เกินไป รอสักครู่' using errcode = 'PT429';
  end if;

  -- Stations the branch has are kept as they are.
  select v_rows || coalesce(jsonb_agg(jsonb_build_object('type', 'station', 'name', x ->> 'name', 'branch', v_name, 'after', jsonb_build_object('key', x ->> 'key'))), '[]') into v_rows
    from jsonb_array_elements(coalesce(p_input -> 'stations', '[]')) x
   where not exists (select 1 from public.kitchen_stations s where s.branch_id = p_branch and s.key = x ->> 'key');

  select string_agg(x ->> 'name', ', ') into v_bad from jsonb_array_elements(coalesce(p_input -> 'dishes', '[]')) x
   where exists (select 1 from public.menu_items m where m.tenant_id = a.tenant_id and m.active and lower(trim(m.name)) = lower(trim(x ->> 'name')));
  if v_bad is not null then raise exception 'มีเมนู % อยู่แล้ว เอาออกจากรายการก่อน', left(v_bad, 300) using errcode = 'P0001'; end if;
  if (select count(distinct lower(trim(x ->> 'name'))) <> count(*) from jsonb_array_elements(coalesce(p_input -> 'dishes', '[]')) x) then raise exception 'ชื่อเมนูซ้ำกัน' using errcode = 'P0001'; end if;
  select string_agg(distinct x ->> 'station_key', ', ') into v_bad from jsonb_array_elements(coalesce(p_input -> 'dishes', '[]')) x
   where x ->> 'station_key' is not null and not exists (select 1 from public.kitchen_stations s where s.branch_id = p_branch and s.key = x ->> 'station_key')
     and not exists (select 1 from jsonb_array_elements(coalesce(p_input -> 'stations', '[]')) s where s ->> 'key' = x ->> 'station_key');
  if v_bad is not null then raise exception 'ไม่มีจุดครัว %', v_bad using errcode = 'P0001'; end if;
  select v_rows || coalesce(jsonb_agg(jsonb_build_object('type', 'dish', 'name', trim(x ->> 'name'), 'after', x - 'name')), '[]') into v_rows from jsonb_array_elements(coalesce(p_input -> 'dishes', '[]')) x;

  select string_agg(d.name, ', ') into v_bad from jsonb_array_elements(coalesce(p_input -> 'options', '[]')) x cross join jsonb_array_elements_text(x -> 'dishes') d(name)
   where not exists (select 1 from jsonb_array_elements(coalesce(p_input -> 'dishes', '[]')) n where lower(trim(n ->> 'name')) = lower(trim(d.name)))
     and not exists (select 1 from public.menu_items m where m.tenant_id = a.tenant_id and m.active and lower(trim(m.name)) = lower(trim(d.name)));
  if v_bad is not null then raise exception 'ไม่พบเมนู % ที่จะให้เลือกเพิ่ม', left(v_bad, 300) using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_input -> 'options', '[]')) x join public.modifier_groups g on g.tenant_id = a.tenant_id and g.active and lower(trim(g.name)) = lower(trim(x ->> 'name'))) then
    raise exception 'มีกลุ่มตัวเลือกชื่อนี้อยู่แล้ว' using errcode = 'P0001';
  end if;
  select v_rows || coalesce(jsonb_agg(jsonb_build_object('type', 'options', 'name', trim(x ->> 'name'), 'after', x - 'name')), '[]') into v_rows from jsonb_array_elements(coalesce(p_input -> 'options', '[]')) x;

  if p_input -> 'room' is not null then
    if exists (select 1 from public.floor_areas where branch_id = p_branch and name = trim(p_input -> 'room' ->> 'name')) then
      raise exception 'สาขานี้มีพื้นที่ชื่อ % แล้ว ใช้ชื่ออื่น', p_input -> 'room' ->> 'name' using errcode = 'P0001';
    end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('type', 'room', 'name', trim(p_input -> 'room' ->> 'name'), 'branch', v_name, 'after', (p_input -> 'room') - 'name'));
  end if;

  if jsonb_array_length(v_rows) = 0 then raise exception 'ไม่มีอะไรต้องตั้ง ร้านมีครบตามนี้แล้ว' using errcode = 'P0001'; end if;
  if jsonb_array_length(v_rows) > 200 then raise exception 'เกิน 200 รายการ แบ่งทำทีละส่วน' using errcode = 'P0001'; end if;
  -- The branch is kept beside the rows until it is approved, then what was made takes its place.
  insert into public.ai_changes (tenant_id, app_id, kind, rows, result, needs_owner, expires_at)
  values (a.tenant_id, a.id, 'setup', v_rows, jsonb_build_object('branch', p_branch), true, now() + interval '7 days') returning * into c;
  perform app.notify_owners(a.tenant_id, 'ai_change', left(a.client_name, 60) || ' เตรียมร้านให้แล้ว รออนุมัติ', 'ดูเมนู จุดครัว และผังโต๊ะ แล้วเลือกอนุมัติหรือไม่อนุมัติ', '/t/' || a.tenant_id || '/connections');
  return app.ai_change_json(c);
end $$;

create function app.run_shop_setup(c public.ai_changes, p_undo boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_branch   uuid := (c.result ->> 'branch')::uuid;
  v_stations jsonb := '[]';
  v_dishes   jsonb := '[]';
  v_options  jsonb := '[]';
  v_room     uuid;
  v_id       uuid;
  v_cat      uuid;
  r          jsonb;
begin
  if p_undo then
    if (c.result ->> 'room') is not null then
      -- Refuses while a guest sits at one, or a booking waits.
      perform public.retire_dining_table(t.id) from public.dining_tables t where t.area_id = (c.result ->> 'room')::uuid and t.active;
      delete from public.floor_areas where id = (c.result ->> 'room')::uuid and tenant_id = c.tenant_id;
    end if;
    update public.modifier_groups set active = false where tenant_id = c.tenant_id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(c.result -> 'options') e);
    update public.menu_items set active = false where tenant_id = c.tenant_id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(c.result -> 'dishes') e);
    -- A station stays when other dishes use it, or it has had work since.
    delete from public.kitchen_stations s where s.tenant_id = c.tenant_id and s.id in (select (e #>> '{}')::uuid from jsonb_array_elements(c.result -> 'stations') e)
       and not exists (select 1 from public.menu_items m where m.tenant_id = c.tenant_id and m.active and m.station_key = s.key)
       and not exists (select 1 from public.orders o where o.branch_id = s.branch_id and o.created_at >= c.decided_at);
    return c.result;
  end if;

  for r in select x from jsonb_array_elements(c.rows) with ordinality j(x, n) order by array_position(array['station', 'dish', 'options', 'room'], x ->> 'type'), n loop
    if r ->> 'type' = 'station' then
      insert into public.kitchen_stations (tenant_id, branch_id, key, name) values (c.tenant_id, v_branch, r -> 'after' ->> 'key', r ->> 'name') on conflict do nothing returning id into v_id;
      if found then v_stations := v_stations || to_jsonb(v_id); end if;
    elsif r ->> 'type' = 'dish' then
      if exists (select 1 from public.menu_items where tenant_id = c.tenant_id and active and lower(trim(name)) = lower(r ->> 'name')) then raise exception 'มีเมนู % อยู่แล้ว', r ->> 'name' using errcode = 'PT409'; end if;
      v_cat := app.menu_category_named(c.tenant_id, r -> 'after' ->> 'category');
      insert into public.menu_items (tenant_id, category_id, name, description, price, takeaway_price, delivery_price, station_key, sort)
      values (c.tenant_id, v_cat, r ->> 'name', nullif(trim(r -> 'after' ->> 'description'), ''), (r -> 'after' ->> 'price')::numeric, (r -> 'after' ->> 'takeaway_price')::numeric, (r -> 'after' ->> 'delivery_price')::numeric,
              r -> 'after' ->> 'station_key', jsonb_array_length(v_dishes)) returning id into v_id;
      v_dishes := v_dishes || to_jsonb(v_id);
    elsif r ->> 'type' = 'options' then
      v_id := public.save_modifier_group(c.tenant_id, jsonb_build_object('name', r ->> 'name', 'minSelect', r -> 'after' -> 'min', 'maxSelect', r -> 'after' -> 'max', 'sort', jsonb_array_length(v_options), 'options', r -> 'after' -> 'options',
        'itemIds', (select coalesce(jsonb_agg(m.id), '[]') from public.menu_items m where m.tenant_id = c.tenant_id and m.active and lower(trim(m.name)) in (select lower(trim(d)) from jsonb_array_elements_text(r -> 'after' -> 'dishes') d))));
      v_options := v_options || to_jsonb(v_id);
    else
      v_room := (public.create_floor_area(v_branch, r ->> 'name', (r -> 'after' ->> 'width')::int, (r -> 'after' ->> 'height')::int) ->> 'id')::uuid;
      perform public.save_floor_area(v_room, (select version from public.floor_areas where id = v_room), r -> 'after' || jsonb_build_object('name', r ->> 'name'), r -> 'after' -> 'elements',
        (select jsonb_agg(t || jsonb_build_object('id', gen_random_uuid())) from jsonb_array_elements(r -> 'after' -> 'tables') t));
    end if;
  end loop;
  return jsonb_build_object('branch', v_branch, 'stations', v_stations, 'dishes', v_dishes, 'options', v_options, 'room', v_room);
end $$;

create function app.menu_category_named(p_tenant uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.menu_categories where tenant_id = p_tenant and active and lower(trim(name)) = lower(trim(p_name)) order by created_at limit 1;
  if v_id is null then
    insert into public.menu_categories (tenant_id, name, sort) values (p_tenant, trim(p_name), (select coalesce(max(sort), 0) + 1 from public.menu_categories where tenant_id = p_tenant)) returning id into v_id;
  end if;
  return v_id;
end $$;

-- As before, and a whole setup.
CREATE OR REPLACE FUNCTION app.run_ai_change(c ai_changes, p_undo boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_from text := case when p_undo then 'after' else 'before' end;
  v_to   text := case when p_undo then 'before' else 'after' end;
  v_made jsonb := '[]';
  v_n    int;
  v_id   uuid;
  v_cat  uuid;
  r      jsonb;
begin
  if c.kind = 'setup' then
    return app.run_shop_setup(c, p_undo);
  elsif c.kind = 'prices' then
    update public.menu_items m set price = (x -> v_to ->> 'price')::numeric, takeaway_price = (x -> v_to ->> 'takeaway_price')::numeric, delivery_price = (x -> v_to ->> 'delivery_price')::numeric
      from jsonb_array_elements(c.rows) x
     where m.id = (x ->> 'id')::uuid and m.tenant_id = c.tenant_id
       and (m.price, m.takeaway_price, m.delivery_price) is not distinct from ((x -> v_from ->> 'price')::numeric, (x -> v_from ->> 'takeaway_price')::numeric, (x -> v_from ->> 'delivery_price')::numeric);
  elsif c.kind = 'on_menu' then
    update public.menu_items m set active = (x -> v_to ->> 'active')::boolean from jsonb_array_elements(c.rows) x
     where m.id = (x ->> 'id')::uuid and m.tenant_id = c.tenant_id and m.active = (x -> v_from ->> 'active')::boolean;
  elsif c.kind = 'stop_promotion' then
    update public.promotions m set active = (x -> v_to ->> 'active')::boolean from jsonb_array_elements(c.rows) x
     where m.id = (x ->> 'id')::uuid and m.tenant_id = c.tenant_id and m.active = (x -> v_from ->> 'active')::boolean;
  elsif c.kind = 'sold_out' then
    v_n := 0;
    for r in select * from jsonb_array_elements(c.rows) loop
      if app.sold_out_state((r ->> 'branch_id')::uuid, (r ->> 'id')::uuid) = r -> v_from ->> 'state' then
        perform public.set_item_sold_out((r ->> 'branch_id')::uuid, (r ->> 'id')::uuid, r -> v_to ->> 'state');
        v_n := v_n + 1;
      end if;
    end loop;
  elsif p_undo then
    -- What was made is taken off, not deleted: it may have been ordered or used already.
    if c.kind = 'add_dishes' then
      update public.menu_items set active = false where tenant_id = c.tenant_id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(c.result) e);
    else
      update public.promotions set active = false where tenant_id = c.tenant_id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(c.result) e);
    end if;
    return c.result;
  elsif c.kind = 'add_dishes' then
    for r in select * from jsonb_array_elements(c.rows) loop
      if exists (select 1 from public.menu_items where tenant_id = c.tenant_id and active and lower(trim(name)) = lower(r ->> 'name')) then
        raise exception 'มีเมนู % อยู่แล้ว', r ->> 'name' using errcode = 'PT409';
      end if;
      select id into v_cat from public.menu_categories where tenant_id = c.tenant_id and active and lower(trim(name)) = lower(r -> 'after' ->> 'category') order by created_at limit 1;
      if v_cat is null then
        insert into public.menu_categories (tenant_id, name, sort) values (c.tenant_id, r -> 'after' ->> 'category', (select coalesce(max(sort), 0) + 1 from public.menu_categories where tenant_id = c.tenant_id)) returning id into v_cat;
      end if;
      insert into public.menu_items (tenant_id, category_id, name, description, price, takeaway_price, delivery_price, station_key)
      values (c.tenant_id, v_cat, r ->> 'name', r -> 'after' ->> 'description', (r -> 'after' ->> 'price')::numeric, (r -> 'after' ->> 'takeaway_price')::numeric, (r -> 'after' ->> 'delivery_price')::numeric,
              -- Cooked where the rest of its category is.
              (select station_key from public.menu_items where tenant_id = c.tenant_id and category_id = v_cat and active and station_key is not null group by station_key order by count(*) desc, station_key limit 1))
      returning id into v_id;
      v_made := v_made || to_jsonb(v_id);
    end loop;
    return v_made;
  else
    r := c.rows -> 0;
    insert into public.promotions (tenant_id, name, description, audience, kind, value, max_discount, min_subtotal, starts_at, ends_at, usage_limit, per_customer_limit, members_only)
    values (c.tenant_id, r ->> 'name', r -> 'after' ->> 'description', 'code', r -> 'after' ->> 'kind', (r -> 'after' ->> 'value')::numeric, (r -> 'after' ->> 'max_discount')::numeric,
            coalesce((r -> 'after' ->> 'min_subtotal')::numeric, 0), (r -> 'after' ->> 'starts_at')::timestamptz, (r -> 'after' ->> 'ends_at')::timestamptz,
            (r -> 'after' ->> 'usage_limit')::int, (r -> 'after' ->> 'per_customer_limit')::int, coalesce((r -> 'after' ->> 'members_only')::boolean, false))
    returning id into v_id;
    perform public.add_promo_code(v_id, r -> 'after' ->> 'code', null);
    return jsonb_build_array(v_id);
  end if;
  if c.kind <> 'sold_out' then get diagnostics v_n = row_count; end if;
  if v_n <> jsonb_array_length(c.rows) then
    raise exception 'มีคนแก้ข้อมูลนี้ไปแล้วระหว่างนั้น ยังไม่ได้เปลี่ยนอะไร ให้ดูค่าปัจจุบันแล้วเริ่มใหม่' using errcode = 'PT409';
  end if;
  return null;
end $function$;

-- As before, and whether a dish has a photo.
CREATE OR REPLACE FUNCTION public.api_menu(p_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k public.api_keys := app.api_key(p_hash);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'category', c.name, 'active', m.active, 'has_photo', coalesce(m.image_path, m.image_url) is not null, 'price', m.price,
                     'takeaway_price', m.takeaway_price, 'delivery_price', m.delivery_price,
                     -- Where a branch differs from the brand.
                     'branches', coalesce((select jsonb_agg(jsonb_build_object('branch_id', o.branch_id, 'price', o.price, 'available', coalesce(o.available, true) and o.sold_out_on is distinct from app.branch_today(o.branch_id)) order by o.branch_id)
                                             from public.menu_item_branch_overrides o where o.menu_item_id = m.id and (k.branch_id is null or o.branch_id = k.branch_id)), '[]'))
                     order by c.sort, c.name, m.sort, m.name)
      from public.menu_items m left join public.menu_categories c on c.id = m.category_id where m.tenant_id = k.tenant_id), '[]');
end $function$;

revoke execute on function public.api_setup(text), public.propose_shop_setup(text, uuid, jsonb), app.run_shop_setup(public.ai_changes, boolean), app.menu_category_named(uuid, text) from public, anon, authenticated;
grant execute on function public.api_setup(text), public.propose_shop_setup(text, uuid, jsonb) to service_role;
