-- AI apps may change the shop when its owner lets them: they propose, the change is shown before and
-- after, then it is applied, and it can be undone. The database works out the "before", keeps what was
-- applied, and decides which changes only the owner may approve. Everything runs with the owner's own rights.

alter table public.ai_apps drop constraint ai_apps_scopes_check,
  add constraint ai_apps_scopes_check check (cardinality(scopes) > 0 and scopes <@ array['shop.read', 'menu.write', 'promo.write'] and 'shop.read' = any (scopes));

create table public.ai_changes (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  app_id      uuid not null references public.ai_apps (id) on delete cascade,
  kind        text not null check (kind in ('prices', 'on_menu', 'sold_out', 'add_dishes', 'promotion', 'stop_promotion')),
  -- One element per dish or promotion: what it is, before, after. `result`: ids of what was made.
  rows        jsonb not null check (jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 200),
  result      jsonb,
  -- Too big for the app to apply on its own say-so.
  needs_owner boolean not null,
  status      text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'undone')),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  decided_at  timestamptz,
  decided_by  uuid references auth.users (id) on delete set null, -- null: applied by the app itself
  undone_at   timestamptz
);
create index on public.ai_changes (tenant_id, created_at desc);
create index on public.ai_changes (app_id, created_at desc);
create index on public.ai_changes (decided_by) where decided_by is not null;
alter table public.ai_changes enable row level security;
revoke all on public.ai_changes from anon, authenticated;

create function app.sold_out_state(p_branch uuid, p_item uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when o.available is distinct from false then 'available' when o.sold_out_on is null then 'until_back'
                               when o.sold_out_on = app.branch_today(p_branch) then 'today' else 'available' end
                     from public.menu_item_branch_overrides o where o.branch_id = p_branch and o.menu_item_id = p_item), 'available')
$$;

-- The app behind a token, when it may do this; API keys only read.
create function app.ai_app(p_hash text, p_scope text) returns public.ai_apps
language plpgsql security definer set search_path = '' as $$
declare
  k public.api_keys := app.api_key(p_hash);
  a public.ai_apps;
begin
  select * into a from public.ai_apps where id = k.id;
  if not found or (p_scope is not null and not p_scope = any (a.scopes)) then
    raise exception 'เจ้าของร้านยังไม่ได้ให้สิทธิ์แก้เรื่องนี้ เชื่อมแอปใหม่แล้วเลือกสิทธิ์เพิ่มได้' using errcode = 'PT403';
  end if;
  return a;
end $$;

-- From here to the end of the transaction the rules see the owner who connected the app, and the history says which app.
create function app.act_for_ai(a public.ai_apps, p_as uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_as, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', (coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}') || jsonb_build_object('x-client-channel', 'ai:' || a.client_name))::text, true);
end $$;

create function app.ai_change_json(c public.ai_changes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'app', (select a.client_name from public.ai_apps a where a.id = c.app_id), 'kind', c.kind, 'rows', c.rows, 'needsOwner', c.needs_owner,
    'status', case when c.status = 'proposed' and c.expires_at <= now() then 'expired' else c.status end,
    'createdAt', c.created_at, 'expiresAt', c.expires_at, 'decidedAt', c.decided_at, 'byOwner', c.decided_by is not null, 'undoneAt', c.undone_at,
    'canUndo', c.status = 'applied' and c.decided_at > now() - interval '7 days')
$$;

create function public.propose_ai_change(p_hash text, p_kind text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a      public.ai_apps := app.ai_app(p_hash, case when p_kind in ('promotion', 'stop_promotion') then 'promo.write' else 'menu.write' end);
  c      public.ai_changes;
  v_in   jsonb := p_input -> 'items';
  v_rows jsonb;
  v_big  boolean := false;
begin
  if jsonb_typeof(v_in) is distinct from 'array' or jsonb_array_length(v_in) not between 1 and 200 then
    raise exception 'ต้องมี 1 ถึง 200 รายการต่อครั้ง' using errcode = 'P0001';
  end if;
  if a.branch_id is not null and p_kind <> 'sold_out' then
    raise exception 'แอปนี้เชื่อมไว้แค่สาขาเดียว แก้เมนูหรือโปรโมชันของทั้งร้านไม่ได้' using errcode = 'PT403';
  end if;
  if (select count(*) from public.ai_changes where app_id = a.id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'แอปเสนอการแก้ไขถี่เกินไป รอสักครู่' using errcode = 'PT429';
  end if;

  if p_kind = 'prices' then
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
             'before', jsonb_build_object('price', m.price, 'takeaway_price', m.takeaway_price, 'delivery_price', m.delivery_price),
             'after', jsonb_build_object('price', n.price, 'takeaway_price', n.takeaway_price, 'delivery_price', n.delivery_price)) order by m.name),
           bool_or(n.price = 0 or n.takeaway_price = 0 or n.delivery_price = 0
             or abs(n.price - m.price) > 0.3 * m.price
             or abs(coalesce(n.takeaway_price, n.price) - coalesce(m.takeaway_price, m.price)) > 0.3 * coalesce(m.takeaway_price, m.price)
             or abs(coalesce(n.delivery_price, n.price) - coalesce(m.delivery_price, m.price)) > 0.3 * coalesce(m.delivery_price, m.price))
      into v_rows, v_big
      from jsonb_array_elements(v_in) i
      join public.menu_items m on m.id = (i ->> 'id')::uuid and m.tenant_id = a.tenant_id
      cross join lateral (select round(case when i ? 'price' then (i ->> 'price')::numeric else m.price end, 2) as price,
                                 round(case when i ? 'takeaway_price' then (i ->> 'takeaway_price')::numeric else m.takeaway_price end, 2) as takeaway_price,
                                 round(case when i ? 'delivery_price' then (i ->> 'delivery_price')::numeric else m.delivery_price end, 2) as delivery_price) n
     where (n.price, n.takeaway_price, n.delivery_price) is distinct from (m.price, m.takeaway_price, m.delivery_price);
    -- Many small steps are one big one: a dish the app already repriced today is the owner's to decide.
    v_big := v_big or exists (
      select 1 from public.ai_changes o cross join jsonb_array_elements(o.rows) r join jsonb_array_elements(v_rows) n on n ->> 'id' = r ->> 'id'
       where o.tenant_id = a.tenant_id and o.kind = 'prices' and o.status = 'applied' and o.decided_by is null and o.decided_at > now() - interval '1 day');
  elsif p_kind = 'on_menu' then
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'before', jsonb_build_object('active', m.active), 'after', jsonb_build_object('active', (i ->> 'active')::boolean)) order by m.name)
      into v_rows from jsonb_array_elements(v_in) i join public.menu_items m on m.id = (i ->> 'id')::uuid and m.tenant_id = a.tenant_id
     where m.active is distinct from (i ->> 'active')::boolean;
  elsif p_kind = 'sold_out' then
    if exists (select 1 from jsonb_array_elements(v_in) i where i ->> 'state' is null or i ->> 'state' not in ('available', 'today', 'until_back')) then
      raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001';
    end if;
    select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'branch_id', b.id, 'branch', b.name,
             'before', jsonb_build_object('state', app.sold_out_state(b.id, m.id)), 'after', jsonb_build_object('state', i ->> 'state')) order by b.name, m.name)
      into v_rows from jsonb_array_elements(v_in) i
      join public.menu_items m on m.id = (i ->> 'id')::uuid and m.tenant_id = a.tenant_id and m.active
      join public.branches b on b.tenant_id = a.tenant_id and b.active and (a.branch_id is null or b.id = a.branch_id) and (i ->> 'branch_id' is null or b.id = (i ->> 'branch_id')::uuid)
     where app.sold_out_state(b.id, m.id) <> i ->> 'state';
  elsif p_kind = 'add_dishes' then
    if exists (select 1 from jsonb_array_elements(v_in) i join public.menu_items m on m.tenant_id = a.tenant_id and m.active and lower(trim(m.name)) = lower(trim(i ->> 'name'))) then
      raise exception 'มีเมนู % อยู่แล้ว', (select string_agg(distinct m.name, ', ') from jsonb_array_elements(v_in) i join public.menu_items m on m.tenant_id = a.tenant_id and m.active and lower(trim(m.name)) = lower(trim(i ->> 'name'))) using errcode = 'P0001';
    end if;
    select jsonb_agg(jsonb_build_object('name', trim(i ->> 'name'), 'after', jsonb_build_object('category', trim(i ->> 'category'), 'description', nullif(trim(i ->> 'description'), ''),
             'price', round((i ->> 'price')::numeric, 2), 'takeaway_price', round((i ->> 'takeaway_price')::numeric, 2), 'delivery_price', round((i ->> 'delivery_price')::numeric, 2)))),
           bool_or((i ->> 'price')::numeric is null or (i ->> 'price')::numeric < 0 or coalesce(trim(i ->> 'name'), '') = '' or length(i ->> 'name') > 120 or coalesce(trim(i ->> 'category'), '') = '' or length(i ->> 'category') > 60)
      into v_rows, v_big from jsonb_array_elements(v_in) i;
    if v_big or (select count(distinct lower(r ->> 'name')) <> count(*) from jsonb_array_elements(v_rows) r) then
      raise exception 'เมนูใหม่ต้องมีชื่อที่ไม่ซ้ำกัน หมวด และราคา' using errcode = 'P0001';
    end if;
    v_big := false;
  elsif p_kind = 'promotion' then
    if not app.has_feature(a.tenant_id, 'promotions') then raise exception 'แพ็กเกจของร้านไม่มีโปรโมชันและคูปอง' using errcode = 'P0001'; end if;
    if jsonb_array_length(v_in) > 1 then raise exception 'เสนอโปรโมชันได้ครั้งละ 1 รายการ' using errcode = 'P0001'; end if;
    v_rows := jsonb_build_array(jsonb_build_object('name', trim(v_in -> 0 ->> 'name'), 'after', (v_in -> 0) - 'name' || jsonb_build_object('code', upper(trim(v_in -> 0 ->> 'code')))));
    v_big := true; -- money off for anyone with the code
  elsif p_kind = 'stop_promotion' then
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'before', jsonb_build_object('active', true), 'after', jsonb_build_object('active', false)))
      into v_rows from jsonb_array_elements(v_in) i join public.promotions p on p.id = (i ->> 'id')::uuid and p.tenant_id = a.tenant_id and p.active;
  else
    raise exception 'ไม่รู้จักการแก้ไขแบบนี้' using errcode = 'P0001';
  end if;

  if v_rows is null then
    raise exception 'ไม่มีอะไรต้องเปลี่ยน ค่าเป็นอย่างที่ขออยู่แล้ว หรือไม่พบเมนูที่ระบุ' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_rows) > 200 then raise exception 'รวมทุกสาขาแล้วเกิน 200 รายการ แบ่งทำทีละส่วน' using errcode = 'P0001'; end if;
  -- More than 20 at once, or over 100 in a day without anyone looking, is the owner's to decide.
  v_big := coalesce(v_big, false) or jsonb_array_length(v_rows) > 20
    or (select coalesce(sum(jsonb_array_length(o.rows)), 0) from public.ai_changes o where o.app_id = a.id and o.decided_by is null and o.decided_at > now() - interval '1 day') + jsonb_array_length(v_rows) > 100;

  insert into public.ai_changes (tenant_id, app_id, kind, rows, needs_owner, expires_at)
  values (a.tenant_id, a.id, p_kind, v_rows, v_big, now() + case when v_big then interval '1 day' else interval '30 minutes' end) returning * into c;
  if v_big then
    perform app.notify_owners(a.tenant_id, 'ai_change', left(a.client_name, 60) || ' ขอแก้ร้าน รออนุมัติ', 'ดูค่าก่อนและหลัง แล้วเลือกอนุมัติหรือไม่อนุมัติ', '/t/' || a.tenant_id || '/connections');
  end if;
  return app.ai_change_json(c);
end $$;

-- Does it, or takes it back. The caller has already become the person responsible (act_for_ai).
create function app.run_ai_change(c public.ai_changes, p_undo boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_from text := case when p_undo then 'after' else 'before' end;
  v_to   text := case when p_undo then 'before' else 'after' end;
  v_made jsonb := '[]';
  v_n    int;
  v_id   uuid;
  v_cat  uuid;
  r      jsonb;
begin
  if c.kind = 'prices' then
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
end $$;

-- One locked change of this shop, ready for the step.
create function app.take_ai_change(p_change uuid, p_undo boolean) returns public.ai_changes
language plpgsql security definer set search_path = '' as $$
declare c public.ai_changes;
begin
  select * into c from public.ai_changes where id = p_change for update;
  if p_undo and (c.status <> 'applied' or c.decided_at < now() - interval '7 days') then
    raise exception 'ย้อนกลับไม่ได้ ยังไม่ได้ใช้ ย้อนไปแล้ว หรือเกิน 7 วัน' using errcode = 'P0001';
  elsif not p_undo and (c.status <> 'proposed' or c.expires_at <= now()) then
    raise exception 'คำขอนี้หมดอายุหรือตัดสินไปแล้ว ให้เสนอใหม่' using errcode = 'P0001';
  end if;
  return c;
end $$;

create function public.apply_ai_change(p_hash text, p_change uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.ai_apps := app.ai_app(p_hash, null);
  c public.ai_changes;
begin
  if not exists (select 1 from public.ai_changes where id = p_change and app_id = a.id) then raise exception 'ไม่พบคำขอนี้' using errcode = 'PT404'; end if;
  c := app.take_ai_change(p_change, false);
  perform app.ai_app(p_hash, case when c.kind in ('promotion', 'stop_promotion') then 'promo.write' else 'menu.write' end);
  if c.needs_owner then raise exception 'เรื่องนี้ต้องให้เจ้าของร้านอนุมัติในหน้า เชื่อมระบบอื่น' using errcode = 'PT403'; end if;
  perform app.act_for_ai(a, a.user_id);
  update public.ai_changes set status = 'applied', decided_at = now(), result = app.run_ai_change(c, false) where id = c.id returning * into c;
  perform app.notify_owners(a.tenant_id, 'ai_change', left(a.client_name, 60) || ' แก้ร้านแล้ว ' || jsonb_array_length(c.rows) || ' รายการ', 'ดูค่าก่อนและหลัง หรือย้อนกลับได้ภายใน 7 วัน', '/t/' || a.tenant_id || '/connections');
  return app.ai_change_json(c);
end $$;

create function public.undo_ai_change(p_hash text, p_change uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.ai_apps := app.ai_app(p_hash, null);
  c public.ai_changes;
begin
  if not exists (select 1 from public.ai_changes where id = p_change and app_id = a.id) then raise exception 'ไม่พบคำขอนี้' using errcode = 'PT404'; end if;
  c := app.take_ai_change(p_change, true);
  perform app.ai_app(p_hash, case when c.kind in ('promotion', 'stop_promotion') then 'promo.write' else 'menu.write' end);
  -- What the owner approved, the owner takes back.
  if c.decided_by is not null then raise exception 'เจ้าของร้านเป็นคนอนุมัติเรื่องนี้ ให้เจ้าของย้อนกลับในหน้า เชื่อมระบบอื่น' using errcode = 'PT403'; end if;
  perform app.act_for_ai(a, a.user_id);
  perform app.run_ai_change(c, true);
  update public.ai_changes set status = 'undone', undone_at = now() where id = c.id returning * into c;
  return app.ai_change_json(c);
end $$;

create function public.recent_ai_changes(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.ai_apps := app.ai_app(p_hash, null);
begin
  return coalesce((select jsonb_agg(app.ai_change_json(c) order by c.created_at desc) from (select * from public.ai_changes where app_id = a.id order by created_at desc limit 20) c), '[]');
end $$;

-- What the MCP server opens each request with: the shop, and what this caller may change.
create function public.mcp_shop(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return public.api_shop(p_hash) || jsonb_build_object('scopes', coalesce((select to_jsonb(a.scopes) from public.ai_apps a where a.id = k.id), '["shop.read"]'));
end $$;

create function public.api_promotions(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.api_keys := app.api_key(p_hash);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'active', p.active, 'kind', p.kind, 'value', p.value, 'max_discount', p.max_discount, 'min_subtotal', p.min_subtotal,
             'starts_at', p.starts_at, 'ends_at', p.ends_at, 'audience', p.audience, 'members_only', p.members_only,
             'used', (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id)) order by p.active desc, p.created_at desc)
      from (select * from public.promotions where tenant_id = k.tenant_id order by active desc, created_at desc limit 50) p), '[]');
end $$;

-- The owner's side.
create function public.ai_changes_of(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_owner(p_tenant);
  return coalesce((select jsonb_agg(app.ai_change_json(c) order by c.created_at desc)
                     from (select * from public.ai_changes where tenant_id = p_tenant and (status <> 'proposed' or needs_owner) order by created_at desc limit 50) c), '[]');
end $$;

create function public.decide_ai_change(p_change uuid, p_do text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.ai_changes;
  a public.ai_apps;
begin
  perform app.assert_owner((select tenant_id from public.ai_changes where id = p_change));
  if p_do is null or p_do not in ('approve', 'reject', 'undo') then raise exception 'unknown step' using errcode = '22023'; end if;
  c := app.take_ai_change(p_change, p_do = 'undo');
  select * into a from public.ai_apps where id = c.app_id;
  if p_do = 'reject' then
    update public.ai_changes set status = 'rejected', decided_at = now(), decided_by = auth.uid() where id = c.id returning * into c;
    return app.ai_change_json(c);
  end if;
  if p_do = 'approve' and not app.ai_app_live(a) then raise exception 'ยกเลิกการเชื่อมกับแอปนี้ไปแล้ว' using errcode = 'P0001'; end if;
  perform app.act_for_ai(a, auth.uid());
  if p_do = 'undo' then
    perform app.run_ai_change(c, true);
    update public.ai_changes set status = 'undone', undone_at = now() where id = c.id returning * into c;
  else
    update public.ai_changes set status = 'applied', decided_at = now(), decided_by = auth.uid(), result = app.run_ai_change(c, false) where id = c.id returning * into c;
  end if;
  return app.ai_change_json(c);
end $$;

-- As before, and which AI app a change came through.
CREATE OR REPLACE FUNCTION public.edit_history(p_tenant uuid, p_from date, p_to date, p_branch uuid DEFAULT NULL::uuid, p_person uuid DEFAULT NULL::uuid, p_events text[] DEFAULT NULL::text[], p_before bigint DEFAULT NULL::bigint, p_size integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_size int := least(greatest(coalesce(p_size, 30), 1), 100);
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Bangkok';
  v_to   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Bangkok';
  v_at   timestamptz := 'infinity';
  r      jsonb;
begin
  perform app.check_edit_history(p_tenant, p_from, p_to);
  if p_before is not null then
    select a.at into v_at from public.audit_log a where a.id = p_before and a.tenant_id = p_tenant;
    if not found then raise exception 'ไม่พบรายการก่อนหน้า โหลดหน้านี้ใหม่' using errcode = 'PT404'; end if;
  end if;

  with hit as materialized (
    select a.* from public.audit_log a
     where a.tenant_id = p_tenant and a.event is not null and a.at >= v_from and a.at < v_to
       and (a.at, a.id) < (v_at, coalesce(p_before, 9223372036854775807))
       and (p_events is null or a.event = any (p_events))
       and (p_person is null or a.actor_user_id = p_person)
       and (p_branch is null or coalesce(a.new_data, a.old_data) ->> 'branch_id' = p_branch::text)
       -- Splitting or merging bills shares a discount out; nobody gave a new one.
       -- (Rows of one transaction have the same `at`.)
       and not (a.event = 'discount' and exists (
             select 1 from public.audit_log s
              where s.tenant_id = a.tenant_id and s.at = a.at and s.table_name = 'bills' and s.row_id <> a.row_id
                and (s.action = 'delete' or s.event = 'discount')))
     order by a.at desc, a.id desc limit v_size + 1),
  page as (select * from hit order by at desc, id desc limit v_size),
  -- Setting a discount writes the bill twice (the choice, then the new totals):
  -- show the bill before the first write and after the last.
  side as (
    select p.id, p.at, p.event, p.action, p.table_name, p.row_id, p.actor_user_id, p.via_grant_id, p.channel,
           case when p.event = 'discount' then (select f.old_data from public.audit_log f
             where f.tenant_id = p.tenant_id and f.table_name = 'bills' and f.row_id = p.row_id and f.at = p.at order by f.id limit 1)
             else p.old_data end as o,
           case when p.event = 'discount' then (select f.new_data from public.audit_log f
             where f.tenant_id = p.tenant_id and f.table_name = 'bills' and f.row_id = p.row_id and f.at = p.at order by f.id desc limit 1)
             else p.new_data end as n
      from page p),
  ref as (
    select s.*, coalesce(s.n, s.o) as d,
           case s.table_name
             when 'bills' then s.row_id::uuid
             when 'order_items' then (select l.bill_id from public.bill_lines l where l.order_item_id = s.row_id::uuid and l.tenant_id = p_tenant limit 1)
             when 'payments' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
             when 'tax_invoices' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
             when 'credit_notes' then (coalesce(s.n, s.o) ->> 'bill_id')::uuid
           end as bill_id
      from side s)
  select jsonb_build_object(
    'next', case when (select count(*) from hit) > v_size then (select id from page order by at, id limit 1) end,
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'at', x.at, 'event', x.event, 'action', x.action, 'table', x.table_name,
      'actorId', x.actor_user_id,
      'actorName', case when x.actor_user_id is not null then coalesce(nullif(trim(actor.display_name), ''), 'ไม่ทราบชื่อ') end,
      'setupTeam', x.via_grant_id is not null,
      'viaAi', case when x.channel like 'ai:%' then substr(x.channel, 4) end,
      'branchName', br.name,
      'billId', x.bill_id,
      'tableLabel', ts.label,
      'subject', case x.table_name
        when 'order_items' then x.d ->> 'name'
        when 'menu_items' then x.d ->> 'name'
        when 'buffet_packages' then x.d ->> 'name'
        when 'menu_item_branch_overrides' then (select m.name from public.menu_items m where m.id = (x.d ->> 'menu_item_id')::uuid and m.tenant_id = p_tenant)
        when 'buffet_package_branch_prices' then (select b.name from public.buffet_packages b where b.id = (x.d ->> 'package_id')::uuid and b.tenant_id = p_tenant)
        when 'role_assignments' then (select coalesce(nullif(trim(pr.display_name), ''), 'ไม่ทราบชื่อ') from public.profiles pr where pr.user_id = (x.d ->> 'user_id')::uuid)
        when 'tax_invoices' then x.d ->> 'number'
        when 'credit_notes' then x.d ->> 'number'
        when 'bills' then case when x.o -> 'promotion_id' is distinct from x.n -> 'promotion_id'
          then (select pm.name from public.promotions pm where pm.id = coalesce(x.n ->> 'promotion_id', x.o ->> 'promotion_id')::uuid and pm.tenant_id = p_tenant) end
        end,
      'qty', case when x.table_name = 'order_items' then x.d -> 'qty' end,
      'roleName', case when x.table_name = 'role_assignments' then (select rl.name from public.roles rl where rl.key = x.d ->> 'role_key') end,
      'amount', case x.event
        when 'bill_voided' then x.d -> 'total'
        when 'bill_changed' then x.d -> 'total'
        when 'item_voided' then to_jsonb((x.d ->> 'qty')::numeric * (x.d ->> 'unit_price')::numeric)
        when 'discount' then case when (x.n ->> 'discount')::numeric > 0 then x.n -> 'discount' else x.o -> 'discount' end
        when 'payment_changed' then x.d -> 'amount'
        when 'drawer_difference' then x.d -> 'difference'
        when 'cash_out' then x.d -> 'amount'
        when 'tax_invoice' then x.d -> 'total'
        when 'credit_note' then coalesce(x.d -> 'total', x.d -> 'amount')
        end,
      'reason', nullif(trim(left(case x.table_name
        when 'bills' then case when x.event = 'bill_voided' then x.n ->> 'void_reason' else coalesce(x.n ->> 'discount_reason', x.o ->> 'discount_reason') end
        when 'order_items' then x.d ->> 'void_reason'
        when 'cash_movements' then x.d ->> 'reason'
        when 'cash_drawer_sessions' then x.d ->> 'note'
        when 'credit_notes' then x.d ->> 'reason'
        end, 500)), ''),
      'before', app.audit_shown(x.table_name, x.o, x.n),
      'after', app.audit_shown(x.table_name, x.n, x.o)
    ) order by x.at desc, x.id desc), '[]'))
    into r
    from ref x
    left join public.profiles actor on actor.user_id = x.actor_user_id
    left join public.branches br on br.id = (x.d ->> 'branch_id')::uuid and br.tenant_id = p_tenant
    left join public.bills bl on bl.id = x.bill_id and bl.tenant_id = p_tenant
    left join public.orders od on x.table_name = 'order_items' and od.id = (x.d ->> 'order_id')::uuid and od.tenant_id = p_tenant
    left join public.table_sessions ts on ts.id = coalesce(bl.session_id, od.session_id) and ts.tenant_id = p_tenant;
  return r;
end $function$;

revoke execute on function app.sold_out_state(uuid, uuid), app.ai_app(text, text), app.act_for_ai(public.ai_apps, uuid), app.ai_change_json(public.ai_changes),
  app.run_ai_change(public.ai_changes, boolean), app.take_ai_change(uuid, boolean), public.propose_ai_change(text, text, jsonb), public.apply_ai_change(text, uuid),
  public.undo_ai_change(text, uuid), public.recent_ai_changes(text), public.mcp_shop(text), public.api_promotions(text), public.ai_changes_of(uuid), public.decide_ai_change(uuid, text)
  from public, anon, authenticated;
grant execute on function public.propose_ai_change(text, text, jsonb), public.apply_ai_change(text, uuid), public.undo_ai_change(text, uuid), public.recent_ai_changes(text),
  public.mcp_shop(text), public.api_promotions(text) to service_role;
grant execute on function public.ai_changes_of(uuid), public.decide_ai_change(uuid, text) to authenticated;
