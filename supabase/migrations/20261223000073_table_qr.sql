-- Two kinds of ordering QR, chosen per branch (branches.settings -> 'qr').
--
--   mode 'table'    the permanent sticker on each table, as before. With confirmFirst, a visit's first QR
--                   order waits until staff accept it, so an old photo of the sticker cannot order.
--   mode 'session'  a new code for each visit, handed over when the table is opened and useless once it
--                   closes. The sticker then shows the menu only.
--
-- A branch that has changed nothing keeps what it had: stickers on, no confirming, nothing printed.
-- Orders that wait live in their own table, so nothing that reads orders (kitchen, bills, printing,
-- reports) can see one before staff accept it.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

/** The branch's QR settings with the defaults filled in. */
create function app.qr_settings(p_branch uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select '{"enabled": true, "mode": "table", "autoPrint": false, "confirmFirst": false}'::jsonb
         || coalesce(nullif(settings -> 'qr', 'null'), '{}')
    from public.branches where id = p_branch
$$;

/** Settings can also be written with the branch itself: a wrong shape would break every customer page. */
create function app.check_branch_qr() returns trigger
language plpgsql set search_path = '' as $$
declare
  v jsonb := new.settings -> 'qr';
  k text;
begin
  if v is null or jsonb_typeof(v) = 'null' or (tg_op = 'UPDATE' and v is not distinct from old.settings -> 'qr') then
    return new;
  end if;
  if jsonb_typeof(v) <> 'object' or (v ? 'mode' and coalesce(v ->> 'mode', '') not in ('table', 'session')) then
    raise exception 'การตั้งค่า QR ไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  foreach k in array array['enabled', 'autoPrint', 'confirmFirst'] loop
    if v ? k and jsonb_typeof(v -> k) <> 'boolean' then
      raise exception 'การตั้งค่า QR ไม่ถูกต้อง' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
create trigger branches_check_qr before insert or update of settings on public.branches
  for each row execute function app.check_branch_qr();

/** Save the branch's QR settings (branch.settings). Takes effect on the next scan. */
create function public.set_branch_qr(p_branch uuid, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b     public.branches;
  clean jsonb;
begin
  select * into b from public.branches where id = p_branch for update;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.id, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่า QR ของสาขานี้' using errcode = 'PT403';
  end if;
  if not coalesce(p_settings ?& array['enabled', 'mode', 'autoPrint', 'confirmFirst'], false) then
    raise exception 'การตั้งค่า QR ไม่ครบ' using errcode = 'P0001';
  end if;
  clean := jsonb_build_object('enabled', p_settings -> 'enabled', 'mode', p_settings -> 'mode',
                              'autoPrint', p_settings -> 'autoPrint', 'confirmFirst', p_settings -> 'confirmFirst');
  update public.branches set settings = coalesce(settings, '{}') || jsonb_build_object('qr', clean) where id = p_branch;
  return clean;
end $$;

-- ---------------------------------------------------------------------------
-- A code for each visit
-- ---------------------------------------------------------------------------

-- A party that was joined by another keeps both codes, so one visit can have several.
create table public.session_qr_codes (
  token      uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  tenant_id  uuid not null,
  branch_id  uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index session_qr_codes_session on public.session_qr_codes (session_id);
create index session_qr_codes_branch on public.session_qr_codes (branch_id);
-- The code is a key: only the functions below read it.
alter table public.session_qr_codes enable row level security;
revoke all on public.session_qr_codes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Orders waiting for staff
-- ---------------------------------------------------------------------------

create table public.qr_order_requests (
  -- Becomes the order's id when accepted, so a resend from the phone never orders twice.
  id         uuid primary key,
  tenant_id  uuid not null,
  branch_id  uuid not null,
  session_id uuid not null,
  -- The table whose sticker was scanned.
  table_id   uuid,
  -- As app.store_order takes them, plus the name and price shown while waiting.
  items      jsonb not null check (jsonb_typeof(items) = 'array'),
  note       text check (char_length(note) <= 500),
  customer_ref text check (char_length(customer_ref) <= 64),
  -- expired: the table closed before anyone decided.
  status     text not null default 'waiting' check (status in ('waiting', 'accepted', 'refused', 'expired')),
  reason     text check (char_length(reason) <= 120),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id) on delete cascade,
  foreign key (table_id, tenant_id) references public.dining_tables (id, tenant_id) on delete set null (table_id)
);
create index qr_order_requests_waiting on public.qr_order_requests (branch_id, created_at) where status = 'waiting';
create index qr_order_requests_branch on public.qr_order_requests (branch_id);
create index qr_order_requests_session on public.qr_order_requests (session_id);
create index qr_order_requests_table on public.qr_order_requests (table_id);
create index qr_order_requests_decided_by on public.qr_order_requests (decided_by);
alter table public.qr_order_requests enable row level security;
revoke all on public.qr_order_requests from public, anon, authenticated;
grant select on public.qr_order_requests to authenticated;
-- Those who can decide; the kitchen never sees an order that has not been accepted.
create policy "staff who take orders read" on public.qr_order_requests for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.write')));
alter publication supabase_realtime add table public.qr_order_requests;

/** A closed table ends what nobody decided: it never carries over to the next guests. */
create function app.expire_qr_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.qr_order_requests set status = 'expired', decided_at = now()
   where session_id = new.id and status = 'waiting';
  return null;
end $$;
create trigger table_sessions_expire_qr after update of status on public.table_sessions
  for each row when (new.status = 'closed' and old.status <> 'closed') execute function app.expire_qr_requests();

/** Must this visit's next sticker order wait? Only until one of its QR orders has been taken. */
create function app.qr_order_waits(p_branch uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (app.qr_settings(p_branch) ->> 'confirmFirst')::boolean
     and not exists (select 1 from public.orders where session_id = p_session and channel = 'qr')
$$;

-- ---------------------------------------------------------------------------
-- What a scanned code opens
-- ---------------------------------------------------------------------------

drop function app.qr_context(uuid);
/**
 * A sticker's or a visit's code. `notice` says why ordering is closed (null: open).
 * The session is left out where the code may not see it: a sticker in a branch that uses visit
 * codes, and a visit's code once the table has closed.
 */
create function app.qr_context(p_token uuid)
returns table (table_id uuid, table_label text, branch_id uuid, tenant_id uuid, qr_enabled boolean,
               session_id uuid, session_status public.session_status, via text, notice text)
language sql stable security definer set search_path = '' as $$
  with code as (
    select t.id as table_id, t.label, t.branch_id, 'table' as via, s.id as session_id, s.status
      from public.dining_tables t
      left join lateral (
        select ss.id, ss.status from public.table_session_tables st
          join public.table_sessions ss on ss.id = st.session_id
         where st.table_id = t.id and ss.status <> 'closed'
         limit 1
      ) s on true
     where t.qr_token = p_token and t.active
    union all
    select null, s.label, s.branch_id, 'session', s.id, s.status
      from public.session_qr_codes q join public.table_sessions s on s.id = q.session_id
     where q.token = p_token
  ), known as (
    select c.*, b.tenant_id, app.qr_settings(b.id) as conf
      from code c
      join public.branches b on b.id = c.branch_id and b.active
      join public.tenants tn on tn.id = b.tenant_id and tn.status in ('trial', 'active')
  ), judged as (
    select k.*, case when not (k.conf ->> 'enabled')::boolean then 'off'
                     when k.via = 'table' and k.conf ->> 'mode' = 'session' then 'visit_only'
                     when k.via = 'session' and k.status = 'closed' then 'ended'
                     when k.session_id is null then 'not_open'
                     when k.status <> 'open' then 'billing' end as notice
      from known k
  )
  select j.table_id, j.label, j.branch_id, j.tenant_id, (j.conf ->> 'enabled')::boolean,
         case when v.visible then j.session_id end, case when v.visible then j.status end, j.via, j.notice
    from judged j
    cross join lateral (select not (j.via = 'table' and j.conf ->> 'mode' = 'session')
                               and j.status is distinct from 'closed' as visible) v
$$;

CREATE OR REPLACE FUNCTION app.buffet_round(p_session uuid, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s        public.table_sessions;
  pkg      public.buffet_packages;
  max_n    int;
  mins     int;
  r_start  timestamptz;
  r_end    timestamptz;
  used     int;
begin
  select * into s from public.table_sessions where id = p_session;
  if s.buffet_package_id is null then return null; end if;
  select * into pkg from public.buffet_packages where id = s.buffet_package_id;
  max_n := (pkg.rules ->> 'max_items_per_round')::int;
  mins := (pkg.rules ->> 'round_minutes')::int;
  if coalesce(max_n, 0) <= 0 or coalesce(mins, 0) <= 0 then return null; end if;

  r_start := s.opened_at + floor(extract(epoch from (p_now - s.opened_at)) / (mins * 60)) * make_interval(mins => mins);
  r_end := r_start + make_interval(mins => mins);
  select coalesce(sum(i.qty), 0) into used
    from public.order_items i join public.orders o on o.id = i.order_id
   where o.session_id = s.id and o.channel = 'qr' and i.buffet_included and i.status <> 'voided'
     and o.created_at >= r_start and o.created_at < r_end;
  -- Orders waiting for staff count too, or a table could queue up more than its round.
  used := used + coalesce((
    select sum((i ->> 'qty')::int)
      from public.qr_order_requests q cross join lateral jsonb_array_elements(q.items) i
     where q.session_id = s.id and q.status = 'waiting' and (i ->> 'buffet_included')::boolean
       and q.created_at >= r_start and q.created_at < r_end), 0);
  return jsonb_build_object(
    'max', max_n, 'used', used, 'remaining', greatest(0, max_n - used), 'endsAt', r_end,
    'endsAtLocal', to_char(r_end at time zone coalesce(
       (select nullif(timezone, '') from public.branches where id = s.branch_id), 'Asia/Bangkok'), 'HH24:MI'));
end $function$;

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

/** What the party ordered, with orders still waiting for staff or refused by them. */
CREATE OR REPLACE FUNCTION public.qr_session_orders(p_token uuid)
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
  if c.session_id is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(x.line order by x.at, x.line ->> 'name')
      from (
        select i.created_at as at, jsonb_build_object(
                 'id', i.id, 'name', i.name, 'qty', i.qty, 'unitPrice', i.unit_price,
                 'buffetIncluded', i.buffet_included, 'status', i.status, 'orderedAt', i.created_at) as line
          from public.orders o join public.order_items i on i.order_id = o.id
         where o.session_id = c.session_id and i.status <> 'voided'
        union all
        select q.created_at, jsonb_build_object(
                 'id', i ->> 'id', 'name', i ->> 'name', 'qty', i -> 'qty', 'unitPrice', i -> 'unit_price',
                 'buffetIncluded', i -> 'buffet_included', 'status', q.status, 'orderedAt', q.created_at, 'reason', q.reason)
          from public.qr_order_requests q cross join lateral jsonb_array_elements(q.items) i
         where q.session_id = c.session_id and q.status in ('waiting', 'refused')
      ) x), '[]');
end $function$;

/** Accept a waiting order (it becomes a normal QR order: kitchen, printers, bill) or refuse it. */
create function public.decide_qr_order(p_request uuid, p_accept boolean, p_reason text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  q        public.qr_order_requests;
  s        public.table_sessions;
  o        public.orders;
  v_status text := case when p_accept then 'accepted' else 'refused' end;
begin
  select * into q from public.qr_order_requests where id = p_request;
  if not found or not app.can_at(q.tenant_id, q.branch_id, 'order.write') then
    raise exception 'ไม่พบออร์เดอร์ที่รอยืนยัน' using errcode = 'PT404';
  end if;
  if p_accept is null then
    raise exception 'เลือกว่าจะรับหรือไม่รับ' using errcode = 'P0001';
  end if;
  -- The party first, as ordering, merging and closing do; then look again.
  select * into s from public.table_sessions where id = q.session_id for update;
  select * into q from public.qr_order_requests where id = p_request for update;
  if q.session_id <> s.id then
    raise exception 'โต๊ะนี้เพิ่งถูกย้ายหรือรวม ลองอีกครั้ง' using errcode = 'PT409';
  end if;
  if q.status = v_status then return v_status; end if; -- a second tap
  if q.status <> 'waiting' then
    raise exception '%', case when q.status = 'expired' then 'โต๊ะนี้ปิดไปแล้ว ออร์เดอร์นี้ถูกยกเลิก'
                              else 'มีคนจัดการออร์เดอร์นี้ไปแล้ว' end using errcode = 'PT409';
  end if;
  if p_accept then
    if s.status <> 'open' then
      raise exception 'โต๊ะนี้กำลังเช็กบิล เปิดให้สั่งเพิ่มก่อนรับออร์เดอร์' using errcode = 'P0001';
    end if;
    o.id := q.id;
    o.tenant_id := q.tenant_id;
    o.branch_id := q.branch_id;
    o.session_id := q.session_id;
    o.channel := 'qr';
    o.pay_timing := 'after';
    o.customer_ref := q.customer_ref;
    o.device_id := 'qr';
    o.note := q.note;
    o.client_created_at := q.created_at;
    perform app.store_order(o, q.items);
  end if;
  update public.qr_order_requests
     set status = v_status, decided_at = now(), decided_by = auth.uid(),
         reason = case when not p_accept then nullif(left(trim(p_reason), 120), '') end
   where id = q.id;
  return v_status;
end $$;

-- ---------------------------------------------------------------------------
-- Handing over and printing a visit's code
-- ---------------------------------------------------------------------------

alter table public.print_jobs drop constraint print_jobs_kind_check;
alter table public.print_jobs add constraint print_jobs_kind_check
  check (kind in ('kitchen', 'receipt', 'test', 'z_report', 'table_qr'));

/** The code to show for a visit: the newest one. */
create function app.session_qr_token(p_session uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select token from public.session_qr_codes where session_id = p_session order by created_at desc, token limit 1
$$;

/** Queue the visit's code on the receipt printer; null when the branch has no printer or bridge. */
create function app.enqueue_session_qr(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s        public.table_sessions;
  v_target jsonb;
  v_token  uuid := app.session_qr_token(p_session);
  v_id     uuid;
begin
  select * into s from public.table_sessions where id = p_session;
  v_target := app.branch_printer(s.branch_id, 'receipt');
  if v_target is null or v_token is null or not app.has_print_bridge(s.branch_id) then return null; end if;
  -- The bridge puts the app's address in front: it is set up with it, and the database does not know it.
  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload)
  select s.tenant_id, s.branch_id, 'table_qr', v_target,
         jsonb_build_object('path', '/q/' || v_token, 'label', s.label, 'shop', t.name, 'branch', b.name, 'at', s.opened_at)
    from public.branches b join public.tenants t on t.id = b.tenant_id where b.id = s.branch_id
  returning id into v_id;
  return v_id;
end $$;

/** A party has just sat down: give it its code, and print it where the branch wants that. */
create function app.start_session_qr(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_conf jsonb;
begin
  insert into public.session_qr_codes (session_id, tenant_id, branch_id)
  select id, tenant_id, branch_id from public.table_sessions where id = p_session;
  select app.qr_settings(branch_id) into v_conf from public.table_sessions where id = p_session;
  if (v_conf ->> 'enabled')::boolean and v_conf ->> 'mode' = 'session' and (v_conf ->> 'autoPrint')::boolean then
    perform app.enqueue_session_qr(p_session);
  end if;
end $$;

/** What the floor plan shows for "QR": which kind this branch uses, and the visit's code. */
create function public.session_qr(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s      public.table_sessions;
  v_conf jsonb;
begin
  select * into s from public.table_sessions where id = p_session and status <> 'closed';
  if not found or not app.can_at(s.tenant_id, s.branch_id, 'table.read') then
    raise exception 'ไม่พบโต๊ะ' using errcode = 'PT404';
  end if;
  v_conf := app.qr_settings(s.branch_id);
  return jsonb_build_object(
    'enabled', v_conf -> 'enabled', 'mode', v_conf -> 'mode',
    -- For those who serve the table; others only learn which kind it is.
    'token', case when v_conf ->> 'mode' = 'session' and app.can_at(s.tenant_id, s.branch_id, 'order.write') then app.session_qr_token(s.id) end,
    'canPrint', app.branch_printer(s.branch_id, 'receipt') is not null and app.has_print_bridge(s.branch_id));
end $$;

/** A new code for the visit (the slip was lost or shared): every earlier one stops working. */
create function public.rotate_session_qr(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s       public.table_sessions := app.session_for_update(p_session, 'order.write');
  v_token uuid;
begin
  delete from public.session_qr_codes where session_id = s.id;
  insert into public.session_qr_codes (session_id, tenant_id, branch_id)
  values (s.id, s.tenant_id, s.branch_id) returning token into v_token;
  return v_token;
end $$;

/** Print the visit's code on the receipt printer. */
create function public.print_session_qr(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s    public.table_sessions := app.session_for_update(p_session, 'order.write');
  v_id uuid;
begin
  if app.qr_settings(s.branch_id) ->> 'mode' <> 'session' then
    raise exception 'สาขานี้ใช้ QR ประจำโต๊ะ ไม่ต้องพิมพ์ทุกครั้งที่เปิดโต๊ะ' using errcode = 'P0001';
  end if;
  v_id := app.enqueue_session_qr(s.id);
  if v_id is null then
    raise exception 'สาขานี้ยังไม่ได้ตั้งเครื่องพิมพ์ใบเสร็จ' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Existing functions, with the code and waiting orders following the party
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.open_table_session(p_branch uuid, p_table_ids uuid[], p_guests_adult integer, p_guests_child integer DEFAULT 0, p_buffet_package_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant uuid;
  v_due    timestamptz;
  v_id     uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch and active;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'order.write') then
    raise exception 'ไม่มีสิทธิ์เปิดโต๊ะที่สาขานี้' using errcode = '42501';
  end if;
  if p_guests_adult < 0 or p_guests_child < 0 or p_guests_adult + p_guests_child = 0
     or p_guests_adult + p_guests_child > 100 then
    raise exception 'จำนวนลูกค้าไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if p_buffet_package_id is not null then
    select now() + make_interval(mins => coalesce(duration_minutes, 0)) into v_due
      from public.buffet_packages where id = p_buffet_package_id and tenant_id = v_tenant and active;
    if not found then
      raise exception 'ไม่พบแพ็กเกจบุฟเฟต์' using errcode = 'P0001';
    end if;
    if v_due = now() then v_due := null; end if;
  end if;

  perform app.lock_free_tables(p_branch, p_table_ids);

  insert into public.table_sessions
    (tenant_id, branch_id, label, guests_adult, guests_child, buffet_package_id, due_at, opened_by)
  values (v_tenant, p_branch, '', p_guests_adult, p_guests_child, p_buffet_package_id, v_due, auth.uid())
  returning id into v_id;

  insert into public.table_session_tables (tenant_id, session_id, table_id)
  select distinct v_tenant, v_id, t from unnest(p_table_ids) t;

  perform app.relabel_session(v_id);
  perform app.start_session_qr(v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.merge_table_sessions(p_target uuid, p_source uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t public.table_sessions;
  s public.table_sessions;
begin
  if p_target = p_source then
    raise exception 'เลือกโต๊ะอื่นเพื่อรวม' using errcode = 'P0001';
  end if;
  -- Lock in id order so two opposite merges can't deadlock.
  if p_target < p_source then
    t := app.session_for_update(p_target, 'order.write');
    s := app.session_for_update(p_source, 'order.write');
  else
    s := app.session_for_update(p_source, 'order.write');
    t := app.session_for_update(p_target, 'order.write');
  end if;
  if t.branch_id <> s.branch_id then
    raise exception 'รวมได้เฉพาะโต๊ะในสาขาเดียวกัน' using errcode = 'P0001';
  end if;
  if t.buffet_package_id is distinct from s.buffet_package_id then
    raise exception 'รวมโต๊ะที่เป็นบุฟเฟต์คนละแพ็กเกจไม่ได้' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bills where session_id = s.id and status = 'paid') then
    raise exception 'โต๊ะที่ชำระเงินแล้วรวมไม่ได้' using errcode = 'P0001';
  end if;

  -- Codes already handed out keep working for the joined party. Before the close, which ends waiting orders.
  update public.session_qr_codes set session_id = t.id where session_id = s.id;
  update public.qr_order_requests set session_id = t.id where session_id = s.id;

  -- Close the source first so its tables count as free when they move.
  update public.table_sessions set status = 'closed', closed_at = now() where id = s.id;
  update public.table_session_tables set session_id = t.id where session_id = s.id;
  update public.orders set session_id = t.id where session_id = s.id;
  update public.bills  set session_id = t.id where session_id = s.id and status = 'open';
  update public.table_sessions
     set guests_adult = t.guests_adult + s.guests_adult,
         guests_child = t.guests_child + s.guests_child,
         opened_at    = least(t.opened_at, s.opened_at)
   where id = t.id;
  perform app.relabel_session(t.id);
end $function$;

CREATE OR REPLACE FUNCTION public.split_table_session(p_session uuid, p_table_ids uuid[], p_guests_adult integer, p_guests_child integer, p_order_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s        public.table_sessions := app.session_for_update(p_session, 'order.write');
  v_tables uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(p_table_ids) x);
  v_orders uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(p_order_ids) x);
  v_own    int := (select count(*) from public.table_session_tables where session_id = s.id);
  v_id     uuid;
begin
  if exists (select 1 from public.bills where session_id = s.id and status <> 'voided') then
    raise exception 'โต๊ะนี้เริ่มเช็กบิลแล้ว แยกโต๊ะไม่ได้ ยกเลิกบิลก่อน หรือใช้แยกบิลแทน' using errcode = 'P0001';
  end if;
  if cardinality(v_tables) = 0 then
    raise exception 'เลือกโต๊ะที่จะแยกออก' using errcode = 'P0001';
  end if;
  if (select count(*) from public.table_session_tables where session_id = s.id and table_id = any(v_tables)) <> cardinality(v_tables) then
    raise exception 'โต๊ะนี้ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;
  if cardinality(v_tables) >= v_own then
    raise exception 'ต้องเหลืออย่างน้อยหนึ่งโต๊ะไว้กับกลุ่มเดิม' using errcode = 'P0001';
  end if;
  if p_guests_adult is null or p_guests_child is null or p_guests_adult < 0 or p_guests_child < 0
     or p_guests_adult + p_guests_child = 0
     or p_guests_adult > s.guests_adult or p_guests_child > s.guests_child
     or p_guests_adult + p_guests_child >= s.guests_adult + s.guests_child then
    raise exception 'จำนวนลูกค้าที่แยกออกไม่ถูกต้อง ต้องมีอย่างน้อย 1 คนทั้งสองกลุ่ม' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders where session_id = s.id and id = any(v_orders)) <> cardinality(v_orders) then
    raise exception 'มีออร์เดอร์ที่ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;

  -- Same buffet and the same clock: they sat down together.
  insert into public.table_sessions
    (tenant_id, branch_id, label, guests_adult, guests_child, buffet_package_id, opened_at, due_at, opened_by)
  values (s.tenant_id, s.branch_id, '', p_guests_adult, p_guests_child, s.buffet_package_id, s.opened_at, s.due_at, auth.uid())
  returning id into v_id;
  delete from public.table_session_tables where session_id = s.id and table_id = any(v_tables);
  insert into public.table_session_tables (tenant_id, session_id, table_id) select s.tenant_id, v_id, x from unnest(v_tables) x;
  update public.orders set session_id = v_id where id = any(v_orders);
  -- An order still waiting goes with the table whose sticker it came from; the first party keeps its own code.
  update public.qr_order_requests set session_id = v_id where session_id = s.id and status = 'waiting' and table_id = any(v_tables);
  update public.table_sessions
     set guests_adult = s.guests_adult - p_guests_adult, guests_child = s.guests_child - p_guests_child
   where id = s.id;
  perform app.relabel_session(s.id);
  perform app.relabel_session(v_id);
  perform app.start_session_qr(v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.customer_view_table(p_branch uuid, p_table uuid, p_part text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t public.dining_tables;
  v_token uuid;
begin
  select * into t from public.dining_tables where id = p_table and branch_id = p_branch and active;
  if not found or not app.can_at(t.tenant_id, t.branch_id, 'branch.settings') then
    raise exception 'ไม่พบโต๊ะนี้' using errcode = 'PT404';
  end if;
  -- Where guests order with the code of their visit, show what that code shows.
  if app.qr_settings(t.branch_id) ->> 'mode' = 'session' then
    select q.token into v_token
      from public.table_session_tables st
      join public.table_sessions s on s.id = st.session_id and s.status <> 'closed'
      join public.session_qr_codes q on q.session_id = s.id
     where st.table_id = t.id order by q.created_at desc, q.token limit 1;
  end if;
  v_token := coalesce(v_token, t.qr_token);
  return case p_part
    when 'menu' then public.qr_menu(v_token)
    when 'orders' then public.qr_session_orders(v_token)
    when 'promo' then public.qr_promo(v_token)
  end;
end $function$;

-- Parties already seated get a code too, so a branch can switch in the middle of the day.
insert into public.session_qr_codes (session_id, tenant_id, branch_id)
select s.id, s.tenant_id, s.branch_id from public.table_sessions s
 where s.status <> 'closed' and exists (select 1 from public.table_session_tables st where st.session_id = s.id);

revoke execute on function app.qr_settings(uuid), app.check_branch_qr(), app.expire_qr_requests(), app.qr_order_waits(uuid, uuid),
  app.qr_context(uuid), app.session_qr_token(uuid), app.enqueue_session_qr(uuid), app.start_session_qr(uuid)
  from public, anon, authenticated;
revoke execute on function public.set_branch_qr(uuid, jsonb), public.decide_qr_order(uuid, boolean, text), public.session_qr(uuid),
  public.rotate_session_qr(uuid), public.print_session_qr(uuid) from public, anon;
grant execute on function public.set_branch_qr(uuid, jsonb), public.decide_qr_order(uuid, boolean, text), public.session_qr(uuid),
  public.rotate_session_qr(uuid), public.print_session_qr(uuid) to authenticated;
