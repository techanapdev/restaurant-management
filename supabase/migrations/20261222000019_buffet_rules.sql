-- Buffet pricing and rules (requirement-form item 7).
--
--  * Packages stay brand-level; a branch may override the price.
--  * Weekday and weekend (Sat/Sun in the branch's time zone, by the time the
--    party sat down) prices, adult and child. Resolution (mirrored by
--    buffetHeadPrices in @rm/restaurant):
--      weekday adult = branch ?? brand
--      weekday child = branch ?? brand ?? weekday adult
--      weekend adult = branch weekend ?? brand weekend ?? weekday adult
--      weekend child = branch weekend ?? brand weekend ?? weekday child
--  * Leftover food: the package sets a fee per (started) 100 g; staff enter
--    the weight at checkout and it is billed like overtime.
--  * Dish limit per round: enforced on QR orders; staff orders from the POS
--    are not limited (that is the staff override) and don't use it up.

alter table public.buffet_packages
  add column weekend_price_adult numeric(12,2) check (weekend_price_adult >= 0),
  add column weekend_price_child numeric(12,2) check (weekend_price_child >= 0);

create table public.buffet_package_branch_prices (
  tenant_id           uuid not null,
  branch_id           uuid not null,
  package_id          uuid not null,
  price_adult         numeric(12,2) check (price_adult >= 0),
  price_child         numeric(12,2) check (price_child >= 0),
  weekend_price_adult numeric(12,2) check (weekend_price_adult >= 0),
  weekend_price_child numeric(12,2) check (weekend_price_child >= 0),
  updated_by          uuid references auth.users (id),
  updated_at          timestamptz not null default now(),
  primary key (branch_id, package_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (package_id, tenant_id) references public.buffet_packages (id, tenant_id) on delete cascade
);
create index on public.buffet_package_branch_prices (tenant_id);
alter table public.buffet_package_branch_prices enable row level security;
create policy "read buffet branch prices" on public.buffet_package_branch_prices for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('menu.read')));
revoke insert, update, delete on public.buffet_package_branch_prices from authenticated, anon;
create trigger audit after insert or update or delete on public.buffet_package_branch_prices
  for each row execute function app.audit();

alter table public.table_sessions
  add column leftover_grams int check (leftover_grams between 0 and 100000);

alter table public.bill_lines drop constraint bill_lines_kind_check;
alter table public.bill_lines add constraint bill_lines_kind_check
  check (kind in ('item', 'buffet', 'overtime', 'leftover'));

create or replace function app.is_weekend(p_branch uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select extract(isodow from p_at at time zone coalesce(
           (select nullif(timezone, '') from public.branches where id = p_branch), 'Asia/Bangkok')) in (6, 7)
$$;

create or replace function app.buffet_head_prices(p_package uuid, p_branch uuid, p_at timestamptz)
returns table (adult numeric, child numeric, weekend boolean)
-- Invoker: the floor plan calls it as the signed-in user, so RLS on packages
-- and branch prices still applies (definer callers like billing see all).
language sql stable security invoker set search_path = '' as $$
  with w as (
    select coalesce(bp.price_adult, p.price_adult) as adult,
           coalesce(bp.price_child, p.price_child, bp.price_adult, p.price_adult) as child,
           coalesce(bp.weekend_price_adult, p.weekend_price_adult) as we_adult,
           coalesce(bp.weekend_price_child, p.weekend_price_child) as we_child
      from public.buffet_packages p
      left join public.buffet_package_branch_prices bp on bp.package_id = p.id and bp.branch_id = p_branch
     where p.id = p_package
  )
  select case when app.is_weekend(p_branch, p_at) then coalesce(we_adult, adult) else adult end,
         case when app.is_weekend(p_branch, p_at) then coalesce(we_child, child) else child end,
         app.is_weekend(p_branch, p_at)
    from w
$$;

-- The party's current round: {max, used, remaining, endsAt, endsAtLocal}, or
-- null when the package has no limit. Counts buffet dishes ordered by QR.
create or replace function app.buffet_round(p_session uuid, p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  return jsonb_build_object(
    'max', max_n, 'used', used, 'remaining', greatest(0, max_n - used), 'endsAt', r_end,
    'endsAtLocal', to_char(r_end at time zone coalesce(
       (select nullif(timezone, '') from public.branches where id = s.branch_id), 'Asia/Bangkok'), 'HH24:MI'));
end $$;

-- -----------------------------------------------------------------------------
-- Editing (brand: menu.write; branch price: branch.settings there, or brand menu.write)
-- -----------------------------------------------------------------------------
create or replace function app.num_or_null(p jsonb, k text) returns numeric
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p -> k) = 'number' then (p ->> k)::numeric end
$$;

create or replace function public.save_buffet_package(p_tenant uuid, p_pkg jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid := nullif(p_pkg ->> 'id', '')::uuid;
  v_rules jsonb := coalesce(p_pkg -> 'rules', '{}');
begin
  if p_tenant not in (select app.my_brand_tenant_ids('menu.write')) then
    raise exception 'ไม่มีสิทธิ์แก้ไขแพ็กเกจบุฟเฟต์' using errcode = 'PT403';
  end if;
  if length(trim(coalesce(p_pkg ->> 'name', ''))) not between 1 and 60 then
    raise exception 'ตั้งชื่อแพ็กเกจ 1-60 ตัวอักษร';
  end if;

  if v_id is null then
    insert into public.buffet_packages (tenant_id, name, price_adult, active)
    values (p_tenant, trim(p_pkg ->> 'name'), 0, true) returning id into v_id;
  elsif not exists (select 1 from public.buffet_packages where id = v_id and tenant_id = p_tenant) then
    raise exception 'ไม่พบแพ็กเกจ' using errcode = 'PT404';
  end if;

  update public.buffet_packages set
    name = trim(p_pkg ->> 'name'),
    price_adult = coalesce(app.num_or_null(p_pkg, 'priceAdult'), 0),
    price_child = app.num_or_null(p_pkg, 'priceChild'),
    weekend_price_adult = app.num_or_null(p_pkg, 'weekendPriceAdult'),
    weekend_price_child = app.num_or_null(p_pkg, 'weekendPriceChild'),
    duration_minutes = nullif(app.num_or_null(p_pkg, 'durationMinutes'), 0)::int,
    active = coalesce((p_pkg ->> 'active')::boolean, true),
    rules = jsonb_strip_nulls(jsonb_build_object(
      'round_minutes', nullif(app.num_or_null(v_rules, 'roundMinutes'), 0)::int,
      'max_items_per_round', nullif(app.num_or_null(v_rules, 'maxItemsPerRound'), 0)::int,
      'overtime_fee_per_15min', nullif(app.num_or_null(v_rules, 'overtimeFeePer15Min'), 0),
      'grace_minutes', nullif(app.num_or_null(v_rules, 'graceMinutes'), 0)::int,
      'leftover_fee_per_100g', nullif(app.num_or_null(v_rules, 'leftoverFeePer100g'), 0)))
   where id = v_id;

  delete from public.buffet_package_items where package_id = v_id;
  insert into public.buffet_package_items (tenant_id, package_id, menu_item_id)
  select p_tenant, v_id, mi.id
    from jsonb_array_elements_text(coalesce(p_pkg -> 'itemIds', '[]')) x(id)
    join public.menu_items mi on mi.id = x.id::uuid and mi.tenant_id = p_tenant
  on conflict do nothing;
  return v_id;
end $$;

-- p_prices null (or all empty) removes the branch's override.
create or replace function public.set_buffet_branch_price(p_branch uuid, p_package uuid, p_prices jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select p.tenant_id into v_tenant
    from public.buffet_packages p join public.branches b on b.tenant_id = p.tenant_id
   where p.id = p_package and b.id = p_branch;
  if v_tenant is null then
    raise exception 'ไม่พบแพ็กเกจหรือสาขา' using errcode = 'PT404';
  end if;
  if not (app.can_at(v_tenant, p_branch, 'branch.settings')
          or v_tenant in (select app.my_brand_tenant_ids('menu.write'))) then
    raise exception 'ไม่มีสิทธิ์ตั้งราคาบุฟเฟต์ของสาขานี้' using errcode = 'PT403';
  end if;

  if p_prices is null or (app.num_or_null(p_prices, 'priceAdult') is null and app.num_or_null(p_prices, 'priceChild') is null
      and app.num_or_null(p_prices, 'weekendPriceAdult') is null and app.num_or_null(p_prices, 'weekendPriceChild') is null) then
    delete from public.buffet_package_branch_prices where branch_id = p_branch and package_id = p_package;
    return;
  end if;
  insert into public.buffet_package_branch_prices
    (tenant_id, branch_id, package_id, price_adult, price_child, weekend_price_adult, weekend_price_child, updated_by)
  values (v_tenant, p_branch, p_package, app.num_or_null(p_prices, 'priceAdult'), app.num_or_null(p_prices, 'priceChild'),
          app.num_or_null(p_prices, 'weekendPriceAdult'), app.num_or_null(p_prices, 'weekendPriceChild'), auth.uid())
  on conflict (branch_id, package_id) do update set
    price_adult = excluded.price_adult, price_child = excluded.price_child,
    weekend_price_adult = excluded.weekend_price_adult, weekend_price_child = excluded.weekend_price_child,
    updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Staff weigh leftovers at checkout; 0 clears. Rebuilds the bill.
create or replace function public.set_leftover(p_session uuid, p_grams int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'bill.settle');
begin
  if p_grams is null or p_grams not between 0 and 100000 then
    raise exception 'น้ำหนักต้องอยู่ระหว่าง 0-100,000 กรัม';
  end if;
  if p_grams > 0 and not exists (
    select 1 from public.buffet_packages p
     where p.id = s.buffet_package_id and (p.rules ->> 'leftover_fee_per_100g')::numeric > 0) then
    raise exception 'แพ็กเกจนี้ไม่ได้ตั้งค่าปรับอาหารเหลือ';
  end if;
  update public.table_sessions set leftover_grams = nullif(p_grams, 0) where id = s.id;
  return public.prepare_session_bill(s.id);
end $$;

revoke execute on function app.is_weekend, app.buffet_head_prices, app.buffet_round, app.num_or_null
  from public, anon, authenticated;
-- branch_floor runs as the caller and needs these (is_weekend only reveals a weekday).
grant execute on function app.is_weekend, app.buffet_head_prices to authenticated;
revoke execute on function public.save_buffet_package, public.set_buffet_branch_price, public.set_leftover from public, anon;
grant execute on function public.save_buffet_package, public.set_buffet_branch_price, public.set_leftover to authenticated;

-- Per-head prices now come from app.buffet_head_prices; leftover lines added.
create or replace function public.prepare_session_bill(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s     public.table_sessions := app.session_for_update(p_session, 'bill.settle');
  v_bill uuid;
  pkg   public.buffet_packages;
  head  record;
  leftover_fee numeric;
  fee   numeric;
  grace int;
  over_ms numeric;
  blocks int;
begin
  -- Voided items leave the unpaid bills they were on.
  delete from public.bill_lines l
   using public.bills b, public.order_items i
   where l.bill_id = b.id and b.session_id = s.id and b.status = 'open'
     and l.order_item_id = i.id and i.status = 'voided'
     and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected');

  select b.id into v_bill from public.bills b
   where b.session_id = s.id and b.status = 'open'
     and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected')
   order by b.opened_at, b.id limit 1;
  if v_bill is null then
    v_bill := gen_random_uuid();
    insert into public.bills (id, tenant_id, branch_id, session_id, opened_by)
    values (v_bill, s.tenant_id, s.branch_id, s.id, auth.uid());
  end if;

  insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount, kind)
  select s.tenant_id, v_bill, u.order_item_id,
         u.name || coalesce(' (' || nullif(u.note, '') || ')', ''),
         u.remaining, u.unit_price, round(u.remaining * u.unit_price, 2), 'item'
    from app.unbilled_items(s.id) u
   where u.remaining > 0;

  if s.buffet_package_id is not null then
    select * into pkg from public.buffet_packages where id = s.buffet_package_id;
    -- Branch override and weekend price, for the day the party sat down.
    select * into head from app.buffet_head_prices(s.buffet_package_id, s.branch_id, s.opened_at);

    -- Per-head charges once per party.
    if not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                    where b.session_id = s.id and b.status <> 'voided' and l.kind = 'buffet') then
      insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
      select s.tenant_id, v_bill, d, q, p, round(q * p, 2), 'buffet'
        from (values (pkg.name || ' (ผู้ใหญ่)' || case when head.weekend then ' วันหยุด' else '' end, s.guests_adult::numeric, head.adult),
                     (pkg.name || ' (เด็ก)' || case when head.weekend then ' วันหยุด' else '' end, s.guests_child::numeric, head.child)) v(d, q, p)
       where q > 0;
    end if;

    -- Overtime is re-measured each time until it is paid.
    delete from public.bill_lines l using public.bills b
     where l.bill_id = b.id and b.session_id = s.id and b.status = 'open' and l.kind = 'overtime'
       and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected');
    fee := (pkg.rules ->> 'overtime_fee_per_15min')::numeric;
    grace := coalesce((pkg.rules ->> 'grace_minutes')::int, 0);
    if s.due_at is not null and fee > 0
       and not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                        where b.session_id = s.id and b.status <> 'voided' and l.kind = 'overtime') then
      over_ms := extract(epoch from (now() - s.due_at)) * 1000 - grace * 60000;
      if over_ms > 0 then
        blocks := ceil(over_ms / (15 * 60000));
        insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
        values (s.tenant_id, v_bill, 'เกินเวลา ' || blocks * 15 || ' นาที', s.guests_adult + s.guests_child,
                fee * blocks, round((s.guests_adult + s.guests_child) * fee * blocks, 2), 'overtime');
      end if;
    end if;

    -- Leftover food: staff enter the weight; re-measured until paid.
    delete from public.bill_lines l using public.bills b
     where l.bill_id = b.id and b.session_id = s.id and b.status = 'open' and l.kind = 'leftover'
       and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected');
    leftover_fee := (pkg.rules ->> 'leftover_fee_per_100g')::numeric;
    if coalesce(s.leftover_grams, 0) > 0 and leftover_fee > 0
       and not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                        where b.session_id = s.id and b.status <> 'voided' and l.kind = 'leftover') then
      insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
      values (s.tenant_id, v_bill, 'อาหารเหลือ ' || s.leftover_grams || ' กรัม (ต่อ 100 กรัม)',
              ceil(s.leftover_grams / 100.0), leftover_fee, round(ceil(s.leftover_grams / 100.0) * leftover_fee, 2), 'leftover');
    end if;
  end if;

  update public.table_sessions set status = 'billing' where id = s.id;
  perform app.recalc_bill(v_bill);
  return v_bill;
end $$;

-- Package prices on the floor plan are this branch's, for today.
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
               'id', p.id, 'name', p.name, 'priceAdult', hp.adult, 'priceChild', hp.child, 'weekend', hp.weekend,
               'durationMinutes', p.duration_minutes) order by p.name)
        from public.buffet_packages p
        join public.branches b on b.tenant_id = p.tenant_id
        cross join lateral app.buffet_head_prices(p.id, p_branch, now()) hp
       where b.id = p_branch and p.active
    ), '[]')
  )
$$;

-- QR menu shows how many buffet dishes are left this round.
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
    'modifierGroups', app.modifier_groups_json(c.tenant_id)
  );
end $$;

-- QR orders respect the buffet dish limit.
create or replace function public.qr_place_order(
  p_token uuid, p_order_id uuid, p_items jsonb, p_note text default null, p_customer_ref text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c        record;
  existing public.orders;
  o        public.orders;
  n_items  int := coalesce(jsonb_array_length(p_items), 0);
  r        jsonb;
  n_new    int;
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

  -- Buffet dish limit per round (QR only: staff can always add from the POS).
  perform 1 from public.table_sessions where id = c.session_id for update;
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
