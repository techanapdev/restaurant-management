-- Menus by time of day (breakfast, lunch sets, weekend specials), and changing many dishes at once.
--
-- A dish with no times is always sold. Times set on the dish itself replace those of its category.
-- Customers (table QR, ordering ahead) can only order a dish while it is on sale; staff at the POS
-- see that it is outside its hours and may still sell it, so an order taken offline is never refused.

create table public.menu_times (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 60),
  -- ISO days, Monday 1 to Sunday 7: the day it starts on.
  days       smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  starts     time not null,
  -- At or before the start: until that time the next day (equal: the whole day).
  ends       time not null,
  updated_at timestamptz not null default now(),
  unique (id, tenant_id)
);
create index on public.menu_times (tenant_id);

create table public.menu_time_links (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  menu_time_id uuid not null,
  category_id  uuid,
  menu_item_id uuid,
  foreign key (menu_time_id, tenant_id) references public.menu_times (id, tenant_id) on delete cascade,
  foreign key (category_id, tenant_id) references public.menu_categories (id, tenant_id) on delete cascade,
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete cascade,
  check (num_nonnulls(category_id, menu_item_id) = 1),
  unique (menu_time_id, category_id),
  unique (menu_time_id, menu_item_id)
);
create index on public.menu_time_links (tenant_id);
create index on public.menu_time_links (category_id) where category_id is not null;
create index on public.menu_time_links (menu_item_id) where menu_item_id is not null;

alter table public.menu_times enable row level security;
alter table public.menu_time_links enable row level security;
create policy "read brand data" on public.menu_times for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('menu.read')));
create policy "write brand data" on public.menu_times for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('menu.write')))
  with check (tenant_id in (select app.my_brand_tenant_ids('menu.write')));
create policy "read brand data" on public.menu_time_links for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('menu.read')));
create policy "write brand data" on public.menu_time_links for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('menu.write')))
  with check (tenant_id in (select app.my_brand_tenant_ids('menu.write')));
revoke all on public.menu_times, public.menu_time_links from anon;
create trigger menu_times_touch before update on public.menu_times for each row execute function app.touch_updated_at();
create trigger audit after insert or update or delete on public.menu_times for each row execute function app.audit();

-- Mirrors onSaleAt in packages/restaurant/src/menu-times.ts. Null times: always on sale.
create function app.on_sale(p_times jsonb, p_at timestamptz, p_tz text) returns boolean
language sql stable set search_path = '' as $$
  select p_times is null or exists (
    select 1
      from jsonb_array_elements(p_times) t
     cross join lateral (select (t ->> 'start')::time as s, (t ->> 'end')::time as e,
                                (p_at at time zone p_tz)::time as at,
                                extract(isodow from p_at at time zone p_tz)::int as today) x
     where (t -> 'days' @> to_jsonb(x.today) and x.at >= x.s and (x.at < x.e or x.e <= x.s))
        -- Past midnight, it is still the evening before's menu.
        or (x.e <= x.s and x.at < x.e and t -> 'days' @> to_jsonb((x.today + 5) % 7 + 1)))
$$;
revoke execute on function app.on_sale(jsonb, timestamptz, text) from public, anon;

create or replace view public.branch_menu with (security_invoker = true) as
SELECT b.id AS branch_id,
    mi.tenant_id,
    mi.id AS menu_item_id,
    mi.category_id,
    mi.name,
    mi.description,
    mi.image_url,
    mi.attributes,
    mi.sort,
    COALESCE(o.price, mi.price) AS price,
    (mi.active AND (NOT s.sold_out)) AS available,
    COALESCE(o.station_key, mi.station_key) AS station_key,
    mi.image_path,
    COALESCE(o.takeaway_price, mi.takeaway_price, o.price, mi.price) AS takeaway_price,
    COALESCE(o.delivery_price, mi.delivery_price, o.price, mi.price) AS delivery_price,
    (mi.active AND s.sold_out) AS sold_out,
        CASE
            WHEN (mi.active AND s.sold_out) THEN o.sold_out_on
            ELSE NULL::date
        END AS sold_out_on,
    -- When it is sold (null: always). Its own times, or else its category's.
    coalesce(
      (select jsonb_agg(jsonb_build_object('days', t.days, 'start', to_char(t.starts, 'HH24:MI'), 'end', to_char(t.ends, 'HH24:MI')) order by t.starts, t.id)
         from public.menu_time_links l join public.menu_times t on t.id = l.menu_time_id where l.menu_item_id = mi.id),
      (select jsonb_agg(jsonb_build_object('days', t.days, 'start', to_char(t.starts, 'HH24:MI'), 'end', to_char(t.ends, 'HH24:MI')) order by t.starts, t.id)
         from public.menu_time_links l join public.menu_times t on t.id = l.menu_time_id where l.category_id = mi.category_id)) AS sale_times
   FROM (((menu_items mi
     JOIN branches b ON ((b.tenant_id = mi.tenant_id)))
     LEFT JOIN menu_item_branch_overrides o ON (((o.branch_id = b.id) AND (o.menu_item_id = mi.id))))
     CROSS JOIN LATERAL ( SELECT (COALESCE((NOT o.available), false) AND ((o.sold_out_on IS NULL) OR (o.sold_out_on >= ((now() AT TIME ZONE b.timezone))::date))) AS sold_out) s);

-- Refuses dishes a customer can't order for the given time. `p_grace`: a little after the end,
-- for a guest who was still choosing.
create function app.assert_on_sale(p_branch uuid, p_items jsonb, p_at timestamptz, p_grace interval default '0') returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_names text;
begin
  select string_agg(distinct m.name, ', ') into v_names
    from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) i
    join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = p_branch
    join public.branches b on b.id = m.branch_id
   where not app.on_sale(m.sale_times, p_at, b.timezone) and not app.on_sale(m.sale_times, p_at - p_grace, b.timezone);
  if v_names is not null then
    raise exception '% ไม่ได้ขายในเวลานี้ กรุณาเอาออกจากรายการแล้วส่งใหม่', v_names using errcode = 'P0001';
  end if;
end $$;
revoke execute on function app.assert_on_sale(uuid, jsonb, timestamptz, interval) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.qr_menu(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c record;
  v_tz text;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  select timezone into v_tz from public.branches where id = c.branch_id;

  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', tn.name, 'theme', tn.theme,
                                        'logoPath', tn.logo_path, 'coverPath', tn.cover_path) from public.tenants tn where tn.id = c.tenant_id),
    'branch', (select jsonb_build_object('name', b.name, 'theme', b.theme) from public.branches b where b.id = c.branch_id),
    'table', c.table_label,
    'orderingOpen', c.notice is null,
    -- Why ordering is closed: off, visit_only, ended, not_open, billing.
    'notice', c.notice,
    -- The next order waits for staff before it reaches the kitchen.
    'firstOrderWaits', c.notice is null and c.via = 'table' and app.qr_order_waits(c.branch_id, c.session_id),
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
        from public.branch_menu m where m.branch_id = c.branch_id and m.available and app.on_sale(m.sale_times, now(), v_tz)), '[]'),
    -- Kept apart from what can be ordered: the page lists them as sold out.
    'soldOutItems', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name,
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url, 'imagePath', m.image_path,
               'stationKey', m.station_key, 'modifierGroupIds', '[]'::jsonb) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.sold_out and app.on_sale(m.sale_times, now(), v_tz)), '[]'),
    'modifierGroups', app.modifier_groups_json(c.tenant_id)
  );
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
  asked    public.qr_order_requests;
  o        public.orders;
  n_items  int := coalesce(jsonb_array_length(p_items), 0);
  r        jsonb;
  n_new    int;
  v_status public.session_status;
  v_lines  jsonb;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;
  -- One order at a time per party: the limits, the first-order rule and closing the table all depend on it.
  if c.session_id is not null then
    select status into v_status from public.table_sessions where id = c.session_id for update;
  end if;

  -- Same order sent twice (retry after a timeout): answer, don't duplicate.
  select * into existing from public.orders where id = p_order_id;
  if found then
    if existing.session_id is distinct from c.session_id then
      raise exception 'order id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('orderId', existing.id, 'inserted', false, 'status', 'accepted');
  end if;
  select * into asked from public.qr_order_requests where id = p_order_id;
  if found then
    if asked.session_id is distinct from c.session_id then
      raise exception 'order id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('orderId', asked.id, 'inserted', false, 'status', asked.status);
  end if;

  if c.notice is not null then
    raise exception '%', case c.notice
      when 'off' then 'ร้านปิดการสั่งผ่าน QR'
      when 'visit_only' then 'ร้านนี้สั่งด้วย QR ที่ได้ตอนเปิดโต๊ะ ขอ QR จากพนักงาน'
      when 'ended' then 'โต๊ะนี้ปิดแล้ว QR นี้สั่งอาหารไม่ได้อีก เรียกพนักงานเพื่อเปิดโต๊ะใหม่'
      when 'billing' then 'โต๊ะนี้กำลังเช็กบิล สั่งเพิ่มกรุณาเรียกพนักงาน'
      else 'ยังไม่ได้เปิดโต๊ะ กรุณาเรียกพนักงาน' end using errcode = 'P0001';
  end if;
  if v_status is distinct from 'open' then -- it changed while this order was on its way
    raise exception 'ยังไม่ได้เปิดโต๊ะ กรุณาเรียกพนักงาน' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or n_items < 1 or n_items > 30 then
    raise exception 'สั่งได้ 1-30 รายการต่อครั้ง' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders
       where session_id = c.session_id and channel = 'qr' and created_at > now() - interval '10 minutes')
     + (select count(*) from public.qr_order_requests
         where session_id = c.session_id and status <> 'accepted' and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'สั่งถี่เกินไป กรุณารอสักครู่' using errcode = 'P0001';
  end if;
  perform app.assert_not_sold_out(c.branch_id, p_items);
  perform app.assert_on_sale(c.branch_id, p_items, now(), '15 minutes');
  if exists (
    select 1 from jsonb_populate_recordset(null::public.order_items, p_items) i
      left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = c.branch_id
     where i.id is null or i.qty is null or i.qty not between 1 and 20
        or m.menu_item_id is null or not m.available
  ) then
    raise exception 'บางเมนูหมดแล้ว กรุณาโหลดเมนูใหม่' using errcode = 'P0001';
  end if;

  -- Buffet dish limit per round (QR only: staff can always add from the POS).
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

  if c.via = 'table' and app.qr_order_waits(c.branch_id, c.session_id) then
    -- Checked and priced as app.store_order will, so what staff accept is what was asked for.
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'menu_item_id', i.menu_item_id, 'qty', i.qty, 'note', left(i.note, 200), 'modifiers', mods.snapshot,
             'name', m.name || case when mods.label <> '' then ' · ' || mods.label else '' end,
             'buffet_included', inc.included,
             'unit_price', mods.delta + case when inc.included then 0
                             else app.channel_price('qr', m.price, m.takeaway_price, m.delivery_price) end))
      into v_lines
      from jsonb_populate_recordset(null::public.order_items, p_items) i
      join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = c.branch_id
      cross join lateral (
        select exists (select 1 from public.table_sessions s
                         join public.buffet_package_items bpi on bpi.package_id = s.buffet_package_id
                        where s.id = c.session_id and bpi.menu_item_id = i.menu_item_id) as included) inc
      cross join lateral app.resolve_modifiers(c.tenant_id, i.menu_item_id, m.name, i.modifiers) mods;
    insert into public.qr_order_requests (id, tenant_id, branch_id, session_id, table_id, items, note, customer_ref)
    values (p_order_id, c.tenant_id, c.branch_id, c.session_id, c.table_id, v_lines, left(p_note, 500), left(p_customer_ref, 64));
    return jsonb_build_object('orderId', p_order_id, 'inserted', true, 'status', 'waiting');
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
  return jsonb_build_object('orderId', o.id, 'inserted', true, 'status', 'accepted');
end $function$;

CREATE OR REPLACE FUNCTION public.preorder_menu(p_branch uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.branches := app.open_branch(p_branch);
  s public.preorder_settings := app.preorder_settings(p_branch);
begin
  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', t.name, 'theme', t.theme, 'logoPath', t.logo_path, 'coverPath', t.cover_path)
               from public.tenants t where t.id = b.tenant_id),
    'branch', jsonb_build_object('name', b.name, 'theme', b.theme),
    'pickup', s.pickup, 'delivery', s.delivery, 'deliveryFee', s.delivery_fee, 'deliveryMin', s.delivery_min,
    'deliveryArea', s.delivery_area, 'note', s.note, 'timezone', b.timezone, 'leadMinutes', s.lead_minutes,
    'policy', (select jsonb_build_object('vatMode', p.vat_mode, 'vatRate', p.vat_rate, 'serviceChargeRate', p.service_rate) from app.bill_policy(b.id) p),
    'slots', coalesce((select jsonb_agg(x order by x) from app.preorder_slots(b.id) x), '[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name)
                              from public.menu_categories c where c.tenant_id = b.tenant_id and c.active), '[]'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name, 'description', m.description,
               'price', m.price, 'takeawayPrice', m.takeaway_price, 'deliveryPrice', m.delivery_price,
               'imageUrl', m.image_url, 'imagePath', m.image_path, 'soldOut', m.sold_out, 'saleTimes', m.sale_times,
               'modifierGroupIds', (select coalesce(jsonb_agg(l.group_id order by l.sort), '[]')
                                      from public.menu_item_modifier_groups l
                                      join public.modifier_groups g on g.id = l.group_id and g.active
                                     where l.menu_item_id = m.menu_item_id)) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = b.id and (m.available or m.sold_out)), '[]'),
    'modifierGroups', app.modifier_groups_json(b.tenant_id));
end $function$;

CREATE OR REPLACE FUNCTION public.place_preorder(p_branch uuid, p_id uuid, p_mode text, p_at timestamp with time zone, p_items jsonb, p_name text, p_phone text, p_privacy_notice_version text, p_address text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b       public.branches := app.open_branch(p_branch);
  s       public.preorder_settings := app.preorder_settings(p_branch);
  v_phone text := app.clean_phone(p_phone);
  v_prior public.preorders;
  v_lines jsonb;
  v_sub   numeric;
  v_fee   numeric := case when p_mode = 'delivery' then s.delivery_fee else 0 end;
  v_total numeric;
  v_token uuid;
begin
  -- Same order sent twice (retry after a timeout): the same answer.
  select * into v_prior from public.preorders where id = p_id;
  if found then
    if v_prior.branch_id <> b.id or v_prior.phone is distinct from v_phone then
      raise exception 'order id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('token', (select token from public.preorder_links where preorder_id = p_id));
  end if;

  if p_privacy_notice_version is null then
    raise exception 'ต้องยอมรับการเก็บข้อมูลเพื่อการสั่งซื้อก่อน' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'กรุณาใส่ชื่อผู้สั่ง' using errcode = 'P0001';
  end if;
  if p_mode is null or p_mode not in ('pickup', 'delivery') or (p_mode = 'pickup' and not s.pickup) or (p_mode = 'delivery' and not s.delivery) then
    raise exception '%', case when s.pickup or s.delivery then 'ร้านไม่รับออร์เดอร์แบบนี้อยู่ กรุณาเลือกใหม่'
                              else 'ร้านยังไม่เปิดรับสั่งล่วงหน้า' end using errcode = 'P0001';
  end if;
  if p_mode = 'delivery' and char_length(trim(coalesce(p_address, ''))) < 10 then
    raise exception 'กรุณาใส่ที่อยู่จัดส่งให้ครบ' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'สั่งได้ 1-30 รายการต่อครั้ง' using errcode = 'P0001';
  end if;

  -- One at a time per branch, so a time is never filled past its limit; and per phone across the shop.
  perform pg_advisory_xact_lock(hashtextextended('preorder:' || b.id, 0));
  perform pg_advisory_xact_lock(hashtextextended('preorder:' || b.tenant_id || ':' || v_phone, 0));
  if not exists (select 1 from app.preorder_slots(b.id) x where x = p_at) then
    raise exception 'เวลานี้เต็มหรือเลยแล้ว กรุณาเลือกเวลาใหม่' using errcode = 'PT409';
  end if;
  if (select count(*) from public.preorders p
       where p.tenant_id = b.tenant_id and p.phone = v_phone and p.status in ('waiting', 'accepted') and app.preorder_live(p)) >= 3 then
    raise exception 'เบอร์นี้มีออร์เดอร์ที่ร้านยังไม่ได้ทำครบ 3 รายการแล้ว' using errcode = 'PT409';
  end if;

  perform app.assert_not_sold_out(b.id, p_items);
  perform app.assert_on_sale(b.id, p_items, p_at); -- when it will be eaten, not when it is ordered
  if exists (
    select 1 from jsonb_populate_recordset(null::public.order_items, p_items) i
      left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = b.id
     where i.id is null or i.qty is null or i.qty not between 1 and 20 or m.menu_item_id is null or not m.available
  ) then
    raise exception 'บางเมนูหมดแล้ว กรุณาโหลดเมนูใหม่' using errcode = 'P0001';
  end if;
  select jsonb_agg(jsonb_build_object(
           'id', i.id, 'menu_item_id', i.menu_item_id, 'qty', i.qty, 'note', left(i.note, 200), 'modifiers', mods.snapshot,
           'name', m.name || case when mods.label <> '' then ' · ' || mods.label else '' end, 'unit_price', v.price)),
         sum(i.qty * v.price)
    into v_lines, v_sub
    from jsonb_populate_recordset(null::public.order_items, p_items) i
    join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = b.id
    cross join lateral app.resolve_modifiers(b.tenant_id, i.menu_item_id, m.name, i.modifiers) mods
    cross join lateral (select mods.delta + app.channel_price(case p_mode when 'delivery' then 'delivery' else 'takeaway' end::public.order_channel,
                                                              m.price, m.takeaway_price, m.delivery_price) as price) v;
  if p_mode = 'delivery' and v_sub < s.delivery_min then
    raise exception 'สั่งจัดส่งขั้นต่ำ % บาท', to_char(s.delivery_min, 'FM999,999,990.##') using errcode = 'P0001';
  end if;
  select t.total into v_total from app.bill_policy(b.id) p
   cross join lateral app.compute_totals(v_sub + v_fee, 0, p.vat_mode, p.vat_rate, p.service_rate) t;

  insert into public.preorders (id, tenant_id, branch_id, mode, wanted_at, items, delivery_fee, total, name, phone, address, note, privacy_notice_version)
  values (p_id, b.tenant_id, b.id, p_mode, p_at, v_lines, v_fee, v_total, left(trim(p_name), 100), v_phone,
          case when p_mode = 'delivery' then left(trim(p_address), 400) end, nullif(left(trim(p_note), 300), ''), left(p_privacy_notice_version, 40));
  insert into public.preorder_links (preorder_id) values (p_id) returning token into v_token;
  return jsonb_build_object('token', v_token);
end $function$;

-- Editing. Both run as the caller: the row policies above decide who may (menu.write for the brand).
create function public.save_menu_time(p_tenant uuid, p_id uuid, p_name text, p_days int[], p_start time, p_end time,
                                      p_categories uuid[], p_items uuid[]) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  if coalesce(cardinality(p_categories), 0) + coalesce(cardinality(p_items), 0) = 0 then
    raise exception 'เลือกหมวดหรือเมนูอย่างน้อย 1 อย่าง' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.menu_times (tenant_id, name, days, starts, ends)
    values (p_tenant, trim(p_name), p_days::smallint[], p_start, p_end) returning id into v_id;
  else
    update public.menu_times set name = trim(p_name), days = p_days::smallint[], starts = p_start, ends = p_end
     where id = p_id and tenant_id = p_tenant returning id into v_id;
    if v_id is null then
      raise exception 'ไม่พบช่วงเวลานี้' using errcode = 'PT404';
    end if;
    delete from public.menu_time_links where menu_time_id = v_id;
  end if;
  insert into public.menu_time_links (tenant_id, menu_time_id, category_id)
  select distinct p_tenant, v_id, c from unnest(p_categories) c;
  insert into public.menu_time_links (tenant_id, menu_time_id, menu_item_id)
  select distinct p_tenant, v_id, i from unnest(p_items) i;
  return v_id;
end $$;

-- Every dish or none. `p_items`: [{id, updatedAt, price?, takeawayPrice?, deliveryPrice?}] with the
-- prices to store; a dish edited since it was loaded refuses the lot, so nobody saves over a price
-- they never saw. `p_set`: {categoryId?, stationKey?, active?} for all of them. A key left out is kept.
create function public.bulk_edit_menu(p_tenant uuid, p_items jsonb, p_set jsonb default '{}') returns int
language plpgsql set search_path = '' as $$
declare
  n int;
begin
  update public.menu_items m
     set price          = case when i ? 'price' then (i ->> 'price')::numeric else m.price end,
         takeaway_price = case when i ? 'takeawayPrice' then (i ->> 'takeawayPrice')::numeric else m.takeaway_price end,
         delivery_price = case when i ? 'deliveryPrice' then (i ->> 'deliveryPrice')::numeric else m.delivery_price end,
         category_id    = case when p_set ? 'categoryId' then (p_set ->> 'categoryId')::uuid else m.category_id end,
         station_key    = case when p_set ? 'stationKey' then p_set ->> 'stationKey' else m.station_key end,
         active         = case when p_set ? 'active' then (p_set ->> 'active')::boolean else m.active end
    from jsonb_array_elements(p_items) i
   where m.id = (i ->> 'id')::uuid and m.tenant_id = p_tenant and m.updated_at = (i ->> 'updatedAt')::timestamptz;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(p_items) then
    raise exception 'มีเมนูที่ถูกแก้ไปแล้วระหว่างนี้ ยังไม่ได้บันทึก โหลดหน้าใหม่แล้วลองอีกครั้ง' using errcode = 'PT409';
  end if;
  return n;
end $$;

revoke execute on function public.save_menu_time(uuid, uuid, text, int[], time, time, uuid[], uuid[]), public.bulk_edit_menu(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_menu_time(uuid, uuid, text, int[], time, time, uuid[], uuid[]), public.bulk_edit_menu(uuid, jsonb, jsonb) to authenticated;
