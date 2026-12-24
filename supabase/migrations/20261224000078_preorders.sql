-- =============================================================================
-- Ordering ahead from the shop's own link: customers pick dishes and a time, then collect them or
-- have the shop deliver. No account and no commission.
--  * A request waits for staff. It becomes an ordinary order (kitchen, queue number, bill) when staff
--    send it to the kitchen: at once when it is wanted soon, otherwise when its time comes.
--  * Prices are the menu's when the customer ordered. The delivery fee is a line of the order, so
--    bills, split bills, reports and offline payment count it like any other line.
--  * Name, phone and address are kept for the order only and removed 90 days later
--    (purge_preorders). Not written to the audit log.
-- =============================================================================

create table public.preorder_settings (
  branch_id      uuid primary key,
  tenant_id      uuid not null,
  pickup         boolean not null default false,
  delivery       boolean not null default false,
  open_time      time not null default '10:00',
  last_time      time not null default '20:00',
  days           int[] not null default '{1,2,3,4,5,6,7}',
  slot_minutes   int not null default 15 check (slot_minutes in (10, 15, 30, 60)),
  /** How long the shop needs: the earliest time offered, and when a later order goes to the kitchen. */
  lead_minutes   int not null default 30 check (lead_minutes between 5 and 1440),
  max_days_ahead int not null default 1 check (max_days_ahead between 0 and 14),
  /** Orders taken for one time; null: no limit. */
  max_per_slot   int check (max_per_slot between 1 and 200),
  delivery_fee   numeric(12,2) not null default 0 check (delivery_fee between 0 and 10000),
  delivery_min   numeric(12,2) not null default 0 check (delivery_min between 0 and 100000),
  delivery_area  text check (char_length(delivery_area) <= 200),
  note           text check (char_length(note) <= 300),
  updated_at     timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  check (last_time >= open_time),
  check (days <@ '{1,2,3,4,5,6,7}' and cardinality(days) between 1 and 7)
);
create index on public.preorder_settings (tenant_id);

create table public.preorders (
  /** Made on the customer's phone, so a resend never orders twice. The order and its party get the same id. */
  id           uuid primary key,
  tenant_id    uuid not null,
  branch_id    uuid not null,
  mode         text not null check (mode in ('pickup', 'delivery')),
  status       text not null default 'waiting' check (status in ('waiting', 'accepted', 'kitchen', 'refused', 'cancelled')),
  wanted_at    timestamptz not null,
  /** As app.store_order takes them, with the names and prices the customer saw. */
  items        jsonb not null,
  delivery_fee numeric(12,2) not null default 0,
  /** With the branch's service charge and VAT. */
  total        numeric(12,2) not null,
  name         text check (char_length(name) <= 100),
  phone        text,
  address      text check (char_length(address) <= 400),
  note         text check (char_length(note) <= 300),
  privacy_notice_version text not null,
  reason       text check (char_length(reason) <= 120),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references auth.users (id) on delete set null,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index preorders_open on public.preorders (branch_id, wanted_at) where status in ('waiting', 'accepted', 'kitchen');
create index on public.preorders (tenant_id, phone) where phone is not null;
create index on public.preorders (decided_by) where decided_by is not null;
create index preorders_wanted_at on public.preorders (wanted_at);

/** The customer's private link, apart so staff who read orders cannot open it. */
create table public.preorder_links (
  preorder_id uuid primary key references public.preorders (id) on delete cascade,
  token       uuid not null unique default gen_random_uuid()
);

alter table public.preorder_settings enable row level security;
alter table public.preorders enable row level security;
alter table public.preorder_links enable row level security;
revoke all on public.preorder_settings, public.preorders, public.preorder_links from anon, authenticated;
grant select on public.preorder_settings, public.preorders to authenticated;
create policy "read preorder settings" on public.preorder_settings for select to authenticated
  using (branch_id in (select app.my_branch_ids('branch.read')));
create policy "read preorders" on public.preorders for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.write')));
alter publication supabase_realtime add table public.preorders;

-- ---------------------------------------------------------------------------
-- Settings and times
-- ---------------------------------------------------------------------------

create function app.preorder_settings(p_branch uuid) returns public.preorder_settings
language plpgsql stable security definer set search_path = '' as $$
declare s public.preorder_settings;
begin
  select * into s from public.preorder_settings where branch_id = p_branch;
  if not found then
    s := row(p_branch, (select tenant_id from public.branches where id = p_branch), false, false, '10:00'::time, '20:00'::time,
             '{1,2,3,4,5,6,7}'::int[], 15, 30, 1, null, 0, 0, null, null, now())::public.preorder_settings;
  end if;
  return s;
end $$;

/** A request nobody answered in time is over: half an hour after the time asked for. */
create function app.preorder_live(p public.preorders) returns boolean
language sql stable set search_path = '' as $$
  select p.status in ('accepted', 'kitchen') or (p.status = 'waiting' and p.wanted_at > now() - interval '30 minutes')
$$;

/** Every time a customer may still choose, soonest first. The only place the rules about times are. */
create function app.preorder_slots(p_branch uuid) returns setof timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  s     public.preorder_settings := app.preorder_settings(p_branch);
  v_tz  text := (select timezone from public.branches where id = p_branch);
  v_day date := (now() at time zone v_tz)::date;
begin
  if not (s.pickup or s.delivery) then return; end if;
  return query
    select x.at
      from generate_series(0, s.max_days_ahead) d
      cross join lateral (
        select (v_day + d + s.open_time + make_interval(mins => n)) at time zone v_tz as at
          from generate_series(0, (extract(epoch from s.last_time - s.open_time) / 60)::int, s.slot_minutes) n) x
     where extract(isodow from v_day + d)::int = any (s.days)
       and x.at >= now() + make_interval(mins => s.lead_minutes)
       and (s.max_per_slot is null or s.max_per_slot > (
              select count(*) from public.preorders p
               where p.branch_id = p_branch and p.wanted_at = x.at and p.status in ('waiting', 'accepted', 'kitchen')))
     order by x.at;
end $$;

create function public.save_preorder_settings(p_branch uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.branches := app.branch_for_settings(p_branch);
begin
  insert into public.preorder_settings as x (branch_id, tenant_id, pickup, delivery, open_time, last_time, days, slot_minutes, lead_minutes,
                                             max_days_ahead, max_per_slot, delivery_fee, delivery_min, delivery_area, note)
  values (b.id, b.tenant_id, (p_settings ->> 'pickup')::boolean, (p_settings ->> 'delivery')::boolean,
          (p_settings ->> 'openTime')::time, (p_settings ->> 'lastTime')::time,
          array(select distinct jsonb_array_elements_text(p_settings -> 'days')::int order by 1),
          (p_settings ->> 'slotMinutes')::int, (p_settings ->> 'leadMinutes')::int, (p_settings ->> 'maxDaysAhead')::int,
          (p_settings ->> 'maxPerSlot')::int, (p_settings ->> 'deliveryFee')::numeric, (p_settings ->> 'deliveryMin')::numeric,
          nullif(trim(p_settings ->> 'deliveryArea'), ''), nullif(trim(p_settings ->> 'note'), ''))
  on conflict (branch_id) do update set
    pickup = excluded.pickup, delivery = excluded.delivery, open_time = excluded.open_time, last_time = excluded.last_time,
    days = excluded.days, slot_minutes = excluded.slot_minutes, lead_minutes = excluded.lead_minutes,
    max_days_ahead = excluded.max_days_ahead, max_per_slot = excluded.max_per_slot, delivery_fee = excluded.delivery_fee,
    delivery_min = excluded.delivery_min, delivery_area = excluded.delivery_area, note = excluded.note, updated_at = now();
exception
  when not_null_violation or invalid_text_representation or invalid_datetime_format then
    raise exception 'ข้อมูลการตั้งค่าไม่ครบหรือไม่ถูกต้อง' using errcode = 'P0001';
  when check_violation then
    raise exception 'ค่าที่ตั้งอยู่นอกช่วงที่รับได้' using errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- The customer's side (called by the server only, which limits the rate first)
-- ---------------------------------------------------------------------------

create function public.preorder_menu(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches := app.open_branch(p_branch);
  s public.preorder_settings := app.preorder_settings(p_branch);
begin
  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', t.name, 'theme', t.theme, 'logoPath', t.logo_path, 'coverPath', t.cover_path)
               from public.tenants t where t.id = b.tenant_id),
    'branch', jsonb_build_object('name', b.name, 'theme', b.theme),
    'pickup', s.pickup, 'delivery', s.delivery, 'deliveryFee', s.delivery_fee, 'deliveryMin', s.delivery_min,
    'deliveryArea', s.delivery_area, 'note', s.note, 'leadMinutes', s.lead_minutes,
    'policy', (select jsonb_build_object('vatMode', p.vat_mode, 'vatRate', p.vat_rate, 'serviceChargeRate', p.service_rate) from app.bill_policy(b.id) p),
    'slots', coalesce((select jsonb_agg(x order by x) from app.preorder_slots(b.id) x), '[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name)
                              from public.menu_categories c where c.tenant_id = b.tenant_id and c.active), '[]'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name, 'description', m.description,
               'price', m.price, 'takeawayPrice', m.takeaway_price, 'deliveryPrice', m.delivery_price,
               'imageUrl', m.image_url, 'imagePath', m.image_path, 'soldOut', m.sold_out,
               'modifierGroupIds', (select coalesce(jsonb_agg(l.group_id order by l.sort), '[]')
                                      from public.menu_item_modifier_groups l
                                      join public.modifier_groups g on g.id = l.group_id and g.active
                                     where l.menu_item_id = m.menu_item_id)) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = b.id and (m.available or m.sold_out)), '[]'),
    'modifierGroups', app.modifier_groups_json(b.tenant_id));
end $$;

create function public.place_preorder(
  p_branch uuid, p_id uuid, p_mode text, p_at timestamptz, p_items jsonb, p_name text, p_phone text,
  p_privacy_notice_version text, p_address text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
end $$;

/** Where an order stands, for its customer and for staff. */
create function app.preorder_state(p public.preorders) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p.status = 'waiting' and not app.preorder_live(p) then 'missed'
    when p.status <> 'kitchen' then p.status
    else (
      select case
          when count(*) filter (where i.status <> 'voided') = 0 then 'refused'
          when bool_and(i.status in ('served', 'voided'))
            or exists (select 1 from public.table_sessions t where t.id = p.id and t.status = 'closed') then 'done'
          when bool_and(i.status in ('ready', 'served', 'voided')) then 'ready'
          else 'kitchen' end
        from public.order_items i where i.order_id = p.id and i.menu_item_id is not null)
  end
$$;

create function public.preorder_by_token(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'shopName', t.name, 'branchName', b.name, 'branchId', b.id, 'code', upper(right(replace(p.id::text, '-', ''), 4)),
    'mode', p.mode, 'state', app.preorder_state(p), 'wantedAt', p.wanted_at, 'reason', p.reason,
    'queue', (select app.queue_text(k.number) from public.pickup_tickets k where k.order_id = p.id),
    'items', (select jsonb_agg(jsonb_build_object('id', i ->> 'id', 'name', i ->> 'name', 'qty', i -> 'qty', 'unitPrice', i -> 'unit_price', 'note', i ->> 'note'))
                from jsonb_array_elements(p.items) i),
    'deliveryFee', p.delivery_fee, 'total', p.total, 'name', p.name, 'address', p.address, 'note', p.note,
    'canCancel', p.status in ('waiting', 'accepted') and app.preorder_live(p))
    from public.preorder_links l
    join public.preorders p on p.id = l.preorder_id
    join public.branches b on b.id = p.branch_id
    join public.tenants t on t.id = p.tenant_id
   where l.token = p_token
$$;

/** Until the kitchen has it. */
create function public.cancel_preorder_by_token(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.preorders;
begin
  select x.* into p from public.preorders x join public.preorder_links l on l.preorder_id = x.id where l.token = p_token for update of x;
  if not found then
    raise exception 'ไม่พบออร์เดอร์นี้' using errcode = 'PT404';
  end if;
  if p.status = 'kitchen' then
    raise exception 'ร้านเริ่มทำอาหารแล้ว ถ้าต้องการเปลี่ยนแปลง กรุณาโทรหาร้าน' using errcode = 'P0001';
  end if;
  if p.status in ('waiting', 'accepted') then
    update public.preorders set status = 'cancelled', decided_at = now() where id = p.id;
  end if;
  return public.preorder_by_token(p_token);
end $$;

-- ---------------------------------------------------------------------------
-- The shop's side
-- ---------------------------------------------------------------------------

/** Orders ahead that still need something at a branch, soonest first. */
create function public.branch_preorders(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
  s public.preorder_settings;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'order.write') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  s := app.preorder_settings(b.id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'code', upper(right(replace(x.id::text, '-', ''), 4)), 'mode', x.mode, 'state', x.state, 'wantedAt', x.wanted_at,
             'createdAt', x.created_at, 'kitchenAt', x.wanted_at - make_interval(mins => s.lead_minutes),
             'items', x.lines, 'deliveryFee', x.delivery_fee, 'total', x.total,
             'name', x.name, 'phone', x.phone, 'address', x.address, 'note', x.note) order by x.wanted_at, x.created_at)
      from (select p.*, app.preorder_state(p) as state,
                   (select jsonb_agg(jsonb_build_object('id', i ->> 'id', 'name', i ->> 'name', 'qty', i -> 'qty', 'unitPrice', i -> 'unit_price', 'note', i ->> 'note'))
                      from jsonb_array_elements(p.items) i) as lines
              from public.preorders p
             where p.branch_id = b.id and p.status in ('waiting', 'accepted', 'kitchen') and p.wanted_at > now() - interval '12 hours') x
     where x.state in ('waiting', 'accepted', 'kitchen', 'ready')), '[]');
end $$;

/** p_action: accept (to the kitchen at once when it is wanted soon), kitchen (now), refuse. Returns the new status. */
create function public.decide_preorder(p_preorder uuid, p_action text, p_reason text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p       public.preorders;
  s       public.preorder_settings;
  o       public.orders;
  v_label text;
begin
  select * into p from public.preorders where id = p_preorder for update;
  if not found or not app.can_at(p.tenant_id, p.branch_id, 'order.write') then
    raise exception 'ไม่พบออร์เดอร์ล่วงหน้านี้' using errcode = 'PT404';
  end if;
  if p_action is null or p_action not in ('accept', 'kitchen', 'refuse') then
    raise exception 'เลือกว่าจะรับหรือไม่รับ' using errcode = 'P0001';
  end if;
  -- A second tap, or a colleague's.
  if (p_action = 'accept' and p.status in ('accepted', 'kitchen')) or (p_action = 'kitchen' and p.status = 'kitchen')
     or (p_action = 'refuse' and p.status = 'refused') then
    return p.status;
  end if;
  if p.status not in ('waiting', 'accepted') or not app.preorder_live(p) then
    raise exception '%', case p.status when 'cancelled' then 'ลูกค้ายกเลิกออร์เดอร์นี้แล้ว'
                                       when 'kitchen' then 'ออร์เดอร์นี้เข้าครัวแล้ว ยกเลิกรายการได้จากโต๊ะของออร์เดอร์'
                                       when 'refused' then 'ร้านไม่รับออร์เดอร์นี้ไปแล้ว'
                                       else 'ออร์เดอร์นี้เลยเวลาแล้ว' end using errcode = 'PT409';
  end if;

  if p_action = 'refuse' then
    update public.preorders set status = 'refused', reason = nullif(left(trim(p_reason), 120), ''), decided_at = now(), decided_by = auth.uid() where id = p.id;
    return 'refused';
  end if;
  s := app.preorder_settings(p.branch_id);
  if p_action = 'accept' and p.wanted_at > now() + make_interval(mins => s.lead_minutes + s.slot_minutes) then
    update public.preorders set status = 'accepted', decided_at = now(), decided_by = auth.uid() where id = p.id;
    return 'accepted';
  end if;

  -- An order at the counter, as sync_orders makes one. No name on it: the kitchen and receipts show the code.
  v_label := case p.mode when 'delivery' then 'ส่ง ' else 'รับ ' end
             || to_char(p.wanted_at at time zone (select timezone from public.branches where id = p.branch_id), 'HH24:MI');
  insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, opened_by)
  values (p.id, p.tenant_id, p.branch_id, v_label || ' #' || upper(right(replace(p.id::text, '-', ''), 4)), 1, auth.uid());
  o.id := p.id;
  o.tenant_id := p.tenant_id;
  o.branch_id := p.branch_id;
  o.session_id := p.id;
  o.channel := case p.mode when 'delivery' then 'delivery' else 'takeaway' end;
  o.pay_timing := 'after';
  o.placed_by := auth.uid();
  o.device_id := 'preorder';
  o.note := 'สั่งล่วงหน้า ' || v_label || ' น.' || coalesce(' · ' || p.note, '');
  o.client_created_at := now();
  perform app.store_order(o, p.items);
  -- The customer pays what they were shown, whatever the menu says now.
  update public.order_items i set unit_price = (q ->> 'unit_price')::numeric
    from jsonb_array_elements(p.items) q
   where i.order_id = p.id and i.id = (q ->> 'id')::uuid and i.unit_price <> (q ->> 'unit_price')::numeric;
  if p.delivery_fee > 0 then
    insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status)
    values (gen_random_uuid(), p.tenant_id, p.branch_id, p.id, 'ค่าจัดส่ง', 1, p.delivery_fee, 'served'); -- nothing to cook
  end if;
  update public.preorders set status = 'kitchen', decided_at = coalesce(decided_at, now()), decided_by = coalesce(decided_by, auth.uid()) where id = p.id;
  return 'kitchen';
end $$;

create function public.purge_preorders() returns int
language sql security definer set search_path = '' as $$
  with gone as (
    update public.preorders set name = null, phone = null, address = null, note = null
     where wanted_at < now() - interval '90 days' and (name is not null or phone is not null or address is not null or note is not null)
    returning 1)
  select count(*)::int from gone
$$;

revoke all on function app.preorder_settings(uuid), app.preorder_live(public.preorders), app.preorder_slots(uuid), app.preorder_state(public.preorders),
  public.save_preorder_settings(uuid, jsonb), public.preorder_menu(uuid),
  public.place_preorder(uuid, uuid, text, timestamptz, jsonb, text, text, text, text, text),
  public.preorder_by_token(uuid), public.cancel_preorder_by_token(uuid), public.branch_preorders(uuid),
  public.decide_preorder(uuid, text, text), public.purge_preorders() from public, anon, authenticated;
grant execute on function public.save_preorder_settings(uuid, jsonb), public.branch_preorders(uuid), public.decide_preorder(uuid, text, text) to authenticated;
grant execute on function public.preorder_menu(uuid), public.place_preorder(uuid, uuid, text, timestamptz, jsonb, text, text, text, text, text),
  public.preorder_by_token(uuid), public.cancel_preorder_by_token(uuid), public.purge_preorders() to service_role;

-- ---------------------------------------------------------------------------
-- The LINE member page also lists the branches that take orders ahead
-- ---------------------------------------------------------------------------
create or replace function app.member_area(p_tenant uuid, p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return jsonb_build_object(
    'tier', app.tier_card(p_tenant, p_customer),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'points', l.delta, 'kind', l.kind,
                                 -- A staff member's note on an adjustment is for the shop, not shown here.
                                 'note', case when l.kind <> 'adjust' then l.note end) order by l.created_at desc)
        from (select * from public.points_ledger where customer_id = p_customer order by created_at desc limit 30) l), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'minTier', (select t.name from public.member_tiers t where t.id = p.min_tier_id), 'locked', not app.tier_ok(p_tenant, p_customer, p.min_tier_id), 
                                 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'points', r.points, 'left', r.stock, 'imagePath', p.image_path) order by r.points, p.name)
        from public.rewards r join public.promotions p on p.id = r.promotion_id
       where r.tenant_id = p_tenant and r.active and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'minTier', (select t.name from public.member_tiers t where t.id = p.min_tier_id), 'locked', not app.tier_ok(p_tenant, p_customer, p.min_tier_id), 
                                 -- The code only for those who may use it.
                                 'code', case when app.tier_ok(p_tenant, p_customer, p.min_tier_id) then x.code end, 'promotion', p.name, 'description', p.description, 'kind', p.kind,
                                 'value', p.value, 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'imagePath', p.image_path, 'saved', exists (select 1 from public.member_saved_codes s where s.customer_id = p_customer and s.code_id = x.id))
                                 order by p.ends_at nulls last, p.created_at desc)
        from public.promotions p
        join lateral (select k.id, k.code from public.promotion_codes k
                       where k.promotion_id = p.id and k.customer_id is null and app.promo_used_up(p, k) is null
                       order by k.created_at limit 1) x on true
       where p.tenant_id = p_tenant and p.show_to_members and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.title, 'body', x.body, 'at', x.created_at,
                                 'endsAt', x.ends_at, 'imagePath', m.image_path, 'price', m.price) order by x.created_at desc)
        from (select * from public.member_posts where tenant_id = p_tenant and active and (ends_at is null or ends_at > now())
               order by created_at desc limit 30) x
        left join public.menu_items m on m.id = x.menu_item_id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'branch', b.name, 'startsAt', r.starts_at, 'party', r.party) order by r.starts_at)
        from public.reservations r join public.branches b on b.id = r.branch_id
       where r.customer_id = p_customer and r.status = 'booked' and r.starts_at > now()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b join public.reservation_settings s on s.branch_id = b.id and s.enabled
       where b.tenant_id = p_tenant and b.active), '[]'::jsonb),
    'orderBranches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'delivery', s.delivery) order by b.name)
        from public.branches b join public.preorder_settings s on s.branch_id = b.id and (s.pickup or s.delivery)
       where b.tenant_id = p_tenant and b.active), '[]'::jsonb));
end $function$;
