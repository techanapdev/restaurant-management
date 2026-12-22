-- =============================================================================
-- Table sessions (seat / merge / add table / close), floor read model, and
-- customer QR self-order.
--
--  * Table sessions are changed only through functions here; clients keep
--    read access via RLS. A table belongs to at most one open session.
--  * Order storage is shared by staff sync (sync_orders) and QR ordering
--    (app.store_order), so prices/buffet rules are decided in one place.
--  * QR functions are callable by anonymous customers. They resolve the
--    table from its secret qr_token, only accept orders while staff have the
--    table open, only accept available menu items, and are rate limited.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Shared order storage
-- -----------------------------------------------------------------------------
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
           coalesce(m.name, i.name),
           i.qty,
           case when inc.included then 0 else coalesce(m.price, i.unit_price) end,
           inc.included,
           coalesce(m.station_key, i.station_key),
           coalesce(i.modifiers, '[]'),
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
    on conflict (id) do nothing;
  end if;
  return ins;
end $$;
revoke execute on function app.store_order from public, anon, authenticated;

create or replace function public.sync_orders(p_batch jsonb)
returns table (order_id uuid, inserted boolean)
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  o public.orders;
begin
  if jsonb_typeof(p_batch) <> 'array' or jsonb_array_length(p_batch) > 100 then
    raise exception 'batch must be an array of at most 100 orders' using errcode = '22023';
  end if;

  for e in select * from jsonb_array_elements(p_batch) loop
    o := jsonb_populate_record(null::public.orders, e -> 'order');

    if o.id is null or o.tenant_id is null or o.branch_id is null or o.channel is null then
      raise exception 'order needs id, tenant_id, branch_id and channel' using errcode = '22023';
    end if;
    if not app.can_at(o.tenant_id, o.branch_id, 'order.write') then
      raise exception 'not allowed to take orders at this branch' using errcode = '42501';
    end if;
    if o.session_id is not null and not exists (
      select 1 from public.table_sessions s
       where s.id = o.session_id and s.branch_id = o.branch_id and s.status <> 'closed'
    ) then
      raise exception 'table session is not open at this branch' using errcode = 'P0001';
    end if;

    o.placed_by := auth.uid();
    o.status := 'open';
    order_id := o.id;
    inserted := app.store_order(o, e -> 'items');
    return next;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Table sessions: write only through functions
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.table_sessions, public.table_session_tables from authenticated;

-- Belt and braces: a table can't join a second open session even via SQL.
create or replace function app.check_table_free() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.table_session_tables st
      join public.table_sessions s on s.id = st.session_id
     where st.table_id = new.table_id and st.session_id <> new.session_id and s.status <> 'closed'
  ) then
    raise exception 'โต๊ะนี้มีลูกค้าอยู่แล้ว' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger table_session_tables_free before insert or update on public.table_session_tables
  for each row execute function app.check_table_free();

create or replace function app.relabel_session(p_session uuid) returns void
language sql security definer set search_path = '' as $$
  update public.table_sessions s
     set label = coalesce((select string_agg(t.label, '+' order by t.label)
                             from public.table_session_tables st
                             join public.dining_tables t on t.id = st.table_id
                            where st.session_id = s.id), s.label)
   where s.id = p_session
$$;

-- Load a session for a change, checking the caller may make it.
create or replace function app.session_for_update(p_session uuid, p_perm text) returns public.table_sessions
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions;
begin
  select * into s from public.table_sessions where id = p_session for update;
  if not found or not app.can_at(s.tenant_id, s.branch_id, 'table.read') then
    raise exception 'ไม่พบโต๊ะ' using errcode = 'PT404';
  end if;
  if not app.can_at(s.tenant_id, s.branch_id, p_perm) then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้' using errcode = '42501';
  end if;
  if s.status = 'closed' then
    raise exception 'โต๊ะนี้ปิดไปแล้ว' using errcode = 'P0001';
  end if;
  return s;
end $$;

-- Lock the given tables (serialises concurrent seatings) and check they are
-- active tables of the branch with no open session.
create or replace function app.lock_free_tables(p_branch uuid, p_tables uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  wanted int := (select count(distinct x) from unnest(p_tables) x);
begin
  if wanted = 0 then
    raise exception 'เลือกอย่างน้อยหนึ่งโต๊ะ' using errcode = 'P0001';
  end if;
  perform 1 from public.dining_tables where id = any(p_tables) order by id for update;
  if (select count(*) from public.dining_tables
       where id = any(p_tables) and branch_id = p_branch and active) <> wanted then
    raise exception 'มีโต๊ะที่ไม่อยู่ในสาขานี้' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.table_session_tables st
      join public.table_sessions s on s.id = st.session_id
     where st.table_id = any(p_tables) and s.status <> 'closed'
  ) then
    raise exception 'โต๊ะนี้มีลูกค้าอยู่แล้ว' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.open_table_session(
  p_branch uuid, p_table_ids uuid[], p_guests_adult int, p_guests_child int default 0,
  p_buffet_package_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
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
  return v_id;
end $$;

create or replace function public.add_table_to_session(p_session uuid, p_table_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'order.write');
begin
  perform app.lock_free_tables(s.branch_id, array[p_table_id]);
  insert into public.table_session_tables (tenant_id, session_id, table_id) values (s.tenant_id, s.id, p_table_id);
  perform app.relabel_session(s.id);
end $$;

-- Merge `p_source` into `p_target`: tables, orders, bills and guests move; source closes.
create or replace function public.merge_table_sessions(p_target uuid, p_source uuid) returns void
language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.update_session_guests(p_session uuid, p_guests_adult int, p_guests_child int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'order.write');
begin
  if p_guests_adult < 0 or p_guests_child < 0 or p_guests_adult + p_guests_child = 0
     or p_guests_adult + p_guests_child > 100 then
    raise exception 'จำนวนลูกค้าไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.table_sessions set guests_adult = p_guests_adult, guests_child = p_guests_child where id = s.id;
end $$;

-- Free the table(s). Needs bill.settle: closing is part of checkout.
create or replace function public.close_table_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'bill.settle');
begin
  if exists (select 1 from public.bills where session_id = s.id and status = 'open') then
    raise exception 'ยังมีบิลค้างชำระ' using errcode = 'P0001';
  end if;
  update public.table_sessions set status = 'closed', closed_at = now() where id = s.id;
end $$;

-- New QR sticker for a table (old printed codes stop working).
create or replace function public.rotate_table_qr(p_table uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables;
  v uuid := gen_random_uuid();
begin
  select * into t from public.dining_tables where id = p_table;
  if not found or not app.can_at(t.tenant_id, t.branch_id, 'table.manage') then
    raise exception 'ไม่มีสิทธิ์ทำรายการนี้' using errcode = '42501';
  end if;
  update public.dining_tables set qr_token = v where id = p_table;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Floor read model (runs as the caller: RLS decides what they see)
-- -----------------------------------------------------------------------------
create or replace function public.branch_floor(p_branch uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'branchName', (select b.name from public.branches b where b.id = p_branch),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'label', t.label, 'zone', t.zone, 'seats', t.seats,
               'layout', t.layout, 'qrToken', t.qr_token,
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

-- Session header for the POS (label, status) - RLS applies.
create or replace function public.session_summary(p_session uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'label', s.label, 'status', s.status, 'branchId', s.branch_id,
                            'guestsAdult', s.guests_adult, 'guestsChild', s.guests_child, 'dueAt', s.due_at)
    from public.table_sessions s where s.id = p_session
$$;

-- Floor changes show up live on other staff devices.
alter publication supabase_realtime add table public.table_sessions;

-- -----------------------------------------------------------------------------
-- QR self-order (anonymous customers)
-- -----------------------------------------------------------------------------

-- Resolve a QR token to its table, branch and current open session.
create or replace function app.qr_context(p_token uuid)
returns table (table_id uuid, table_label text, branch_id uuid, tenant_id uuid,
               qr_enabled boolean, session_id uuid, session_status public.session_status)
language sql stable security definer set search_path = '' as $$
  select t.id, t.label, b.id, b.tenant_id,
         coalesce((b.settings -> 'qr' ->> 'enabled')::boolean, true),
         s.id, s.status
    from public.dining_tables t
    join public.branches b on b.id = t.branch_id and b.active
    join public.tenants tn on tn.id = b.tenant_id and tn.status in ('trial', 'active')
    left join lateral (
      select ss.id, ss.status from public.table_session_tables st
        join public.table_sessions ss on ss.id = st.session_id
       where st.table_id = t.id and ss.status <> 'closed'
       limit 1
    ) s on true
   where t.qr_token = p_token and t.active
$$;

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
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url,
               'stationKey', m.station_key) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.available), '[]')
  );
end $$;

create or replace function public.qr_place_order(
  p_token uuid, p_order_id uuid, p_items jsonb, p_note text default null, p_customer_ref text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c        record;
  existing public.orders;
  o        public.orders;
  n_items  int := coalesce(jsonb_array_length(p_items), 0);
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  -- Same order sent twice (retry after a timeout): answer, don't duplicate.
  select * into existing from public.orders where id = p_order_id;
  if found then
    if existing.session_id is distinct from c.session_id then
      raise exception 'order id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('orderId', existing.id, 'inserted', false);
  end if;

  if not c.qr_enabled then
    raise exception 'ร้านปิดการสั่งผ่าน QR' using errcode = 'P0001';
  end if;
  if c.session_status is distinct from 'open' then
    raise exception 'ยังไม่ได้เปิดโต๊ะ กรุณาเรียกพนักงาน' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or n_items < 1 or n_items > 30 then
    raise exception 'สั่งได้ 1-30 รายการต่อครั้ง' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders
       where session_id = c.session_id and channel = 'qr' and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'สั่งถี่เกินไป กรุณารอสักครู่' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_populate_recordset(null::public.order_items, p_items) i
      left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = c.branch_id
     where i.id is null or i.qty is null or i.qty not between 1 and 20
        or m.menu_item_id is null or not m.available
  ) then
    raise exception 'บางเมนูหมดแล้ว กรุณาโหลดเมนูใหม่' using errcode = 'P0001';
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
  return jsonb_build_object('orderId', o.id, 'inserted', true);
end $$;

-- What this table has ordered so far, for the customer's status view.
create or replace function public.qr_session_orders(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'name', i.name, 'qty', i.qty, 'unitPrice', i.unit_price,
             'buffetIncluded', i.buffet_included, 'status', i.status, 'orderedAt', i.created_at)
             order by i.created_at, i.name)
      from public.orders o join public.order_items i on i.order_id = o.id
     where o.session_id = c.session_id and i.status <> 'voided'), '[]');
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function public.open_table_session, public.add_table_to_session,
  public.merge_table_sessions, public.update_session_guests, public.close_table_session,
  public.rotate_table_qr, public.branch_floor, public.session_summary from public, anon;
grant execute on function public.open_table_session, public.add_table_to_session,
  public.merge_table_sessions, public.update_session_guests, public.close_table_session,
  public.rotate_table_qr, public.branch_floor, public.session_summary to authenticated;

revoke execute on function public.qr_menu, public.qr_place_order, public.qr_session_orders from public;
grant execute on function public.qr_menu, public.qr_place_order, public.qr_session_orders to anon, authenticated;
revoke execute on function app.qr_context from public, anon, authenticated;
