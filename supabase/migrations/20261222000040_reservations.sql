-- Table reservations.
--
--  * Customers book online through the shop's public link (/book/<branch>): date, time, party
--    size and, if they like, a zone (floor area). The system picks the smallest free table that
--    fits. Only the booking API calls these functions (service role), after its rate limit.
--  * Staff book for a caller from the floor screen, picking tables or letting the system pick.
--  * Both write reservation_tables, where an exclusion constraint makes double booking of one
--    table for overlapping times impossible, however the request arrives.
--  * Each branch sets its slot length, booking length, hours, days, party limit and how far
--    ahead; online booking is off until the branch turns it on.
--  * Statuses: booked -> seated (opens the table session) | cancelled | no_show.
--
-- Personal data (PDPA): name and phone only, for the booking itself. Online bookings record the
-- privacy notice version the customer accepted. Name, phone and note are erased 90 days after
-- the booking time (purge_reservations); counts stay for reporting. Not written to the audit log.

create extension if not exists btree_gist with schema extensions;

create table public.reservation_settings (
  branch_id        uuid primary key,
  tenant_id        uuid not null,
  enabled          boolean not null default false,
  slot_minutes     int  not null default 30 check (slot_minutes in (15, 30, 60)),
  duration_minutes int  not null default 90 check (duration_minutes between 30 and 360),
  open_time        time not null default '11:00',
  last_time        time not null default '20:00',
  -- ISO weekdays the shop takes bookings: 1 = Monday ... 7 = Sunday.
  days             int[] not null default '{1,2,3,4,5,6,7}'
                   check (days <@ '{1,2,3,4,5,6,7}' and cardinality(days) between 1 and 7),
  max_party        int  not null default 8 check (max_party between 1 and 50),
  min_lead_minutes int  not null default 60 check (min_lead_minutes between 0 and 2880),
  max_days_ahead   int  not null default 30 check (max_days_ahead between 1 and 180),
  -- How long a booked table waits for late guests before staff may mark a no-show.
  grace_minutes    int  not null default 15 check (grace_minutes between 0 and 120),
  note             text check (note is null or char_length(note) <= 300),
  updated_at       timestamptz not null default now(),
  check (last_time >= open_time),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.reservation_settings (tenant_id);

create table public.reservations (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  branch_id       uuid not null,
  area_id         uuid,
  party           int  not null check (party between 1 and 100),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  status          text not null default 'booked' check (status in ('booked', 'seated', 'cancelled', 'no_show')),
  source          text not null check (source in ('online', 'staff')),
  -- Null once purged (90 days after starts_at).
  name            text check (name is null or char_length(name) between 1 and 100),
  phone           text check (phone is null or phone ~ '^0[0-9]{8,9}$'),
  note            text check (note is null or char_length(note) <= 300),
  privacy_notice_version text check (privacy_notice_version is null or privacy_notice_version ~ '^[A-Za-z0-9._-]{1,20}$'),
  session_id      uuid,
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at > starts_at),
  check (source = 'staff' or privacy_notice_version is not null or name is null),
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (area_id, branch_id) references public.floor_areas (id, branch_id) on delete set null (area_id),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id) on delete set null (session_id)
);
create index on public.reservations (branch_id, starts_at);
create index on public.reservations (tenant_id);
create index on public.reservations (area_id);
create index on public.reservations (session_id);
create index on public.reservations (created_by);
create index on public.reservations (branch_id, phone) where status = 'booked';
create trigger reservations_touch before update on public.reservations
  for each row execute function app.touch_updated_at();

-- Which tables a booking holds. `held` follows the booking's status; while held, no two rows of
-- one table may overlap in time.
create table public.reservation_tables (
  tenant_id      uuid not null,
  reservation_id uuid not null,
  table_id       uuid not null,
  during         tstzrange not null,
  held           boolean not null default true,
  primary key (reservation_id, table_id),
  foreign key (reservation_id, tenant_id) references public.reservations (id, tenant_id) on delete cascade,
  foreign key (table_id, tenant_id) references public.dining_tables (id, tenant_id) on delete cascade,
  constraint reservation_tables_no_overlap exclude using gist (table_id with =, during with &&) where (held)
);
create index on public.reservation_tables (table_id);
create index on public.reservation_tables (tenant_id);

-- The token in an online customer's link: lets them see and cancel that booking only. Kept apart
-- so staff screens (and realtime) never carry it.
create table public.reservation_links (
  reservation_id uuid primary key references public.reservations (id) on delete cascade,
  token          uuid not null unique default gen_random_uuid()
);

create or replace function app.sync_reservation_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.reservation_tables
     set held = new.status in ('booked', 'seated'),
         during = tstzrange(new.starts_at, new.ends_at)
   where reservation_id = new.id;
  return null;
end $$;
create trigger reservations_hold after update of status, starts_at, ends_at on public.reservations
  for each row execute function app.sync_reservation_hold();

-- -----------------------------------------------------------------------------
-- Access: staff of the branch read; every write goes through the functions below.
-- -----------------------------------------------------------------------------
alter table public.reservation_settings enable row level security;
alter table public.reservations enable row level security;
alter table public.reservation_tables enable row level security;
alter table public.reservation_links enable row level security;

create policy "read reservation settings" on public.reservation_settings for select to authenticated
  using (branch_id in (select app.my_branch_ids('branch.read')));
create policy "read reservations" on public.reservations for select to authenticated
  using (branch_id in (select app.my_branch_ids('table.read')));
create policy "read reservation tables" on public.reservation_tables for select to authenticated
  using (reservation_id in (select id from public.reservations));

revoke all on public.reservation_settings, public.reservations, public.reservation_tables from public, anon;
revoke insert, update, delete on public.reservation_settings, public.reservations, public.reservation_tables from authenticated;
revoke all on public.reservation_links from public, anon, authenticated;

alter publication supabase_realtime add table public.reservations;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- The branch's settings, or the defaults when it never saved any.
create or replace function app.reservation_settings(p_branch uuid) returns public.reservation_settings
language plpgsql stable security definer set search_path = '' as $$
declare s public.reservation_settings;
begin
  select * into s from public.reservation_settings where branch_id = p_branch;
  if not found then
    s := row(p_branch, (select tenant_id from public.branches where id = p_branch), false, 30, 90,
             '11:00'::time, '20:00'::time, '{1,2,3,4,5,6,7}'::int[], 8, 60, 30, 15, null, now())::public.reservation_settings;
  end if;
  return s;
end $$;

-- Active tables of the branch that fit the party and are free for the whole period, smallest first.
create or replace function app.free_tables(p_branch uuid, p_from timestamptz, p_to timestamptz, p_party int default 1,
                                           p_area uuid default null)
returns setof public.dining_tables
language sql stable security definer set search_path = '' as $$
  select t.* from public.dining_tables t
   where t.branch_id = p_branch and t.active and t.seats >= p_party
     and (p_area is null or t.area_id = p_area)
     and not exists (
       select 1 from public.reservation_tables rt
        where rt.table_id = t.id and rt.held and rt.during && tstzrange(p_from, p_to))
   order by t.seats, t.label
$$;

-- Thai mobile/landline as digits only, or an error.
create or replace function app.clean_phone(p_phone text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p_phone, ''), '[\s()-]', '', 'g');
begin
  if v like '+66%' then v := '0' || substr(v, 4); end if;
  if v !~ '^0[0-9]{8,9}$' then
    raise exception 'เบอร์โทรไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  return v;
end $$;

-- Hold the given tables for the booking; a table taken in the meantime raises PT409.
create or replace function app.hold_tables(r public.reservations, p_tables uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reservation_tables (tenant_id, reservation_id, table_id, during)
  select r.tenant_id, r.id, t, tstzrange(r.starts_at, r.ends_at) from unnest(p_tables) t;
exception when exclusion_violation then
  raise exception 'โต๊ะนี้ถูกจองช่วงเวลานี้แล้ว' using errcode = 'PT409';
end $$;

-- Why an online booking at this time would be refused, or null when it is fine.
create or replace function app.booking_problem(s public.reservation_settings, p_tz text, p_start timestamptz, p_party int)
returns text
language plpgsql stable set search_path = '' as $$
declare
  v_local timestamp := p_start at time zone p_tz;
  v_today date := (now() at time zone p_tz)::date;
begin
  if not s.enabled then return 'ร้านยังไม่เปิดรับจองออนไลน์'; end if;
  if p_party < 1 or p_party > s.max_party then
    return format('จองออนไลน์ได้ไม่เกิน %s คน กรุณาโทรหาร้าน', s.max_party);
  end if;
  if p_start < now() + make_interval(mins => s.min_lead_minutes) then
    return format('ต้องจองล่วงหน้าอย่างน้อย %s นาที', s.min_lead_minutes);
  end if;
  if v_local::date > v_today + s.max_days_ahead then
    return format('จองล่วงหน้าได้ไม่เกิน %s วัน', s.max_days_ahead);
  end if;
  if not (extract(isodow from v_local)::int = any (s.days)) then return 'วันนี้ร้านไม่รับจอง'; end if;
  if v_local::time < s.open_time or v_local::time > s.last_time
     or (extract(hour from v_local)::int * 60 + extract(minute from v_local)::int) % s.slot_minutes <> 0
     or extract(second from v_local) <> 0 then
    return 'เวลานี้ไม่อยู่ในรอบที่รับจอง';
  end if;
  return null;
end $$;

create or replace function app.open_branch(p_branch uuid) returns public.branches
language plpgsql stable security definer set search_path = '' as $$
declare b public.branches;
begin
  select br.* into b from public.branches br
    join public.tenants tn on tn.id = br.tenant_id and tn.status in ('trial', 'active')
   where br.id = p_branch and br.active;
  if not found then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  return b;
end $$;

-- -----------------------------------------------------------------------------
-- Online (booking API only, service role)
-- -----------------------------------------------------------------------------

-- What a customer may pick on one day: zones and the times with a table free for the party.
create or replace function public.booking_availability(p_branch uuid, p_date date, p_party int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b      public.branches := app.open_branch(p_branch);
  s      public.reservation_settings := app.reservation_settings(p_branch);
  v_party int := greatest(1, least(coalesce(p_party, 2), 50));
  v_slots jsonb := '[]';
  t      time;
  v_at   timestamptz;
  v_areas uuid[];
begin
  if s.enabled and p_date is not null then
    t := s.open_time;
    while t <= s.last_time loop
      v_at := (p_date + t) at time zone b.timezone;
      if app.booking_problem(s, b.timezone, v_at, v_party) is null then
        select array_agg(distinct f.area_id) into v_areas
          from app.free_tables(p_branch, v_at, v_at + make_interval(mins => s.duration_minutes), v_party) f
         where f.area_id is not null;
        if exists (select 1 from app.free_tables(p_branch, v_at, v_at + make_interval(mins => s.duration_minutes), v_party)) then
          v_slots := v_slots || jsonb_build_object('time', to_char(t, 'HH24:MI'), 'startsAt', v_at,
                                                   'areaIds', to_jsonb(coalesce(v_areas, '{}')));
        end if;
      end if;
      exit when t + make_interval(mins => s.slot_minutes) <= t; -- wrapped past midnight
      t := t + make_interval(mins => s.slot_minutes);
    end loop;
  end if;

  return jsonb_build_object(
    'branchName', b.name,
    'enabled', s.enabled,
    'settings', jsonb_build_object(
      'slotMinutes', s.slot_minutes, 'durationMinutes', s.duration_minutes, 'maxParty', s.max_party,
      'minLeadMinutes', s.min_lead_minutes, 'maxDaysAhead', s.max_days_ahead, 'days', to_jsonb(s.days),
      'note', s.note),
    'today', (now() at time zone b.timezone)::date,
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.sort, a.name)
                         from public.floor_areas a
                        where a.branch_id = p_branch
                          and exists (select 1 from public.dining_tables d where d.area_id = a.id and d.active)), '[]'),
    'slots', v_slots);
end $$;

create or replace function public.book_table_online(
  p_branch uuid, p_starts_at timestamptz, p_party int, p_name text, p_phone text,
  p_privacy_notice_version text, p_area uuid default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b       public.branches := app.open_branch(p_branch);
  s       public.reservation_settings := app.reservation_settings(p_branch);
  v_phone text := app.clean_phone(p_phone);
  v_end   timestamptz;
  v_why   text;
  r       public.reservations;
  t       public.dining_tables;
  v_token uuid;
begin
  if p_privacy_notice_version is null then
    raise exception 'ต้องยอมรับการเก็บชื่อและเบอร์โทรเพื่อการจองก่อน' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'กรุณาใส่ชื่อผู้จอง' using errcode = 'P0001';
  end if;
  v_why := app.booking_problem(s, b.timezone, p_starts_at, p_party);
  if v_why is not null then
    raise exception '%', v_why using errcode = 'P0001';
  end if;
  if p_area is not null and not exists (select 1 from public.floor_areas where id = p_area and branch_id = p_branch) then
    raise exception 'ไม่พบโซนนี้' using errcode = 'P0001';
  end if;
  v_end := p_starts_at + make_interval(mins => s.duration_minutes);

  -- One phone: one booking per day at a branch, and at most three upcoming across the shop.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || b.tenant_id || ':' || v_phone, 0));
  if exists (select 1 from public.reservations
              where branch_id = p_branch and phone = v_phone and status = 'booked'
                and (starts_at at time zone b.timezone)::date = (p_starts_at at time zone b.timezone)::date) then
    raise exception 'เบอร์นี้มีการจองวันเดียวกันอยู่แล้ว ดูหรือยกเลิกได้จากลิงก์ที่ได้รับตอนจอง' using errcode = 'PT409';
  end if;
  if (select count(*) from public.reservations
       where tenant_id = b.tenant_id and phone = v_phone and status = 'booked' and starts_at > now()) >= 3 then
    raise exception 'เบอร์นี้มีการจองล่วงหน้าครบ 3 รายการแล้ว' using errcode = 'PT409';
  end if;

  insert into public.reservations (tenant_id, branch_id, area_id, party, starts_at, ends_at, source,
                                   name, phone, note, privacy_notice_version, created_by)
  values (b.tenant_id, p_branch, p_area, p_party, p_starts_at, v_end, 'online',
          trim(p_name), v_phone, nullif(trim(p_note), ''), p_privacy_notice_version, null)
  returning * into r;

  -- Smallest fitting table; if another booking took it a moment ago, the next one.
  for t in select * from app.free_tables(p_branch, p_starts_at, v_end, p_party, p_area) loop
    begin
      perform app.hold_tables(r, array[t.id]);
      insert into public.reservation_links (reservation_id) values (r.id) returning token into v_token;
      return jsonb_build_object('id', r.id, 'token', v_token, 'startsAt', r.starts_at, 'party', r.party,
                                'branchName', b.name);
    exception when sqlstate 'PT409' then
      null; -- try the next table
    end;
  end loop;
  raise exception 'เวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น' using errcode = 'PT409';
end $$;

-- The customer's own booking, by the token in their link.
create or replace function public.reservation_by_token(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'branchName', b.name, 'startsAt', r.starts_at, 'party', r.party, 'status', r.status, 'name', r.name,
    'area', (select a.name from public.floor_areas a where a.id = r.area_id),
    'canCancel', r.status = 'booked' and r.starts_at > now())
    from public.reservation_links l
    join public.reservations r on r.id = l.reservation_id
    join public.branches b on b.id = r.branch_id
   where l.token = p_token
$$;

create or replace function public.cancel_reservation_by_token(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.reservations;
begin
  select r2.* into r from public.reservations r2 join public.reservation_links l on l.reservation_id = r2.id
   where l.token = p_token for update of r2;
  if not found then
    raise exception 'ไม่พบการจองนี้' using errcode = 'PT404';
  end if;
  if r.status <> 'booked' or r.starts_at <= now() then
    raise exception 'การจองนี้ยกเลิกออนไลน์ไม่ได้แล้ว กรุณาโทรหาร้าน' using errcode = 'P0001';
  end if;
  update public.reservations set status = 'cancelled' where id = r.id;
  return public.reservation_by_token(p_token);
end $$;

-- -----------------------------------------------------------------------------
-- Staff
-- -----------------------------------------------------------------------------

-- Tables free for a period (to pick for a phone booking).
create or replace function public.reservation_free_tables(p_branch uuid, p_starts_at timestamptz, p_minutes int default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
  s public.reservation_settings := app.reservation_settings(p_branch);
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'table.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'seats', t.seats, 'areaId', t.area_id)
                                    order by t.label)
                     from app.free_tables(p_branch, p_starts_at,
                                          p_starts_at + make_interval(mins => coalesce(p_minutes, s.duration_minutes))) t), '[]');
end $$;

create or replace function public.create_reservation(
  p_branch uuid, p_starts_at timestamptz, p_party int, p_name text, p_phone text,
  p_table_ids uuid[] default null, p_minutes int default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b       public.branches;
  s       public.reservation_settings := app.reservation_settings(p_branch);
  v_min   int := coalesce(p_minutes, s.duration_minutes);
  v_end   timestamptz;
  v_tables uuid[] := p_table_ids;
  r       public.reservations;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'table.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.id, 'order.write') then
    raise exception 'ไม่มีสิทธิ์รับจองโต๊ะที่สาขานี้' using errcode = 'PT403';
  end if;
  if p_party is null or p_party < 1 or p_party > 100 then
    raise exception 'จำนวนคนไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v_min < 15 or v_min > 720 then
    raise exception 'ระยะเวลาจองต้องอยู่ระหว่าง 15 นาที ถึง 12 ชั่วโมง' using errcode = 'P0001';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '15 minutes' then
    raise exception 'เวลาจองต้องไม่ย้อนหลัง' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'กรุณาใส่ชื่อผู้จอง' using errcode = 'P0001';
  end if;
  v_end := p_starts_at + make_interval(mins => v_min);

  if v_tables is null or cardinality(v_tables) = 0 then
    select array[t.id] into v_tables from app.free_tables(p_branch, p_starts_at, v_end, p_party) t limit 1;
    if v_tables is null then
      raise exception 'ไม่มีโต๊ะว่างที่นั่งพอในเวลานี้ เลือกโต๊ะเอง (รวมโต๊ะ) หรือเปลี่ยนเวลา' using errcode = 'PT409';
    end if;
  elsif cardinality(v_tables) > 12
     or (select count(*) from public.dining_tables where id = any (v_tables) and branch_id = p_branch and active)
        <> cardinality(array(select distinct unnest(v_tables))) then
    raise exception 'โต๊ะที่เลือกไม่ถูกต้อง' using errcode = 'P0001';
  end if;

  insert into public.reservations (tenant_id, branch_id, party, starts_at, ends_at, source, name, phone, note)
  values (b.tenant_id, p_branch, p_party, p_starts_at, v_end, 'staff', trim(p_name),
          case when nullif(trim(p_phone), '') is null then null else app.clean_phone(p_phone) end,
          nullif(trim(p_note), ''))
  returning * into r;
  perform app.hold_tables(r, array(select distinct unnest(v_tables)));
  return r.id;
end $$;

create or replace function app.reservation_for_staff(p_id uuid) returns public.reservations
language plpgsql security definer set search_path = '' as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = p_id for update;
  if not found or not app.can_at(r.tenant_id, r.branch_id, 'table.read') then
    raise exception 'ไม่พบการจองนี้' using errcode = 'PT404';
  end if;
  if not app.can_at(r.tenant_id, r.branch_id, 'order.write') then
    raise exception 'ไม่มีสิทธิ์จัดการการจองที่สาขานี้' using errcode = 'PT403';
  end if;
  return r;
end $$;

-- Cancel (any time before seating) or mark a no-show (after the grace period).
create or replace function public.set_reservation_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservations := app.reservation_for_staff(p_id);
  s public.reservation_settings := app.reservation_settings(r.branch_id);
begin
  if p_status not in ('cancelled', 'no_show') then
    raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if r.status <> 'booked' then
    raise exception 'การจองนี้ไม่ได้รอลูกค้าอยู่แล้ว' using errcode = 'PT409';
  end if;
  if p_status = 'no_show' and now() < r.starts_at + make_interval(mins => s.grace_minutes) then
    raise exception 'ยังไม่เลยเวลารอ % นาทีหลังเวลาจอง', s.grace_minutes using errcode = 'P0001';
  end if;
  update public.reservations set status = p_status where id = r.id;
end $$;

-- The party arrived: open a table session on the booked tables.
create or replace function public.seat_reservation(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.reservations := app.reservation_for_staff(p_id);
  v_session uuid;
begin
  if r.status <> 'booked' then
    raise exception 'การจองนี้ไม่ได้รอลูกค้าอยู่แล้ว' using errcode = 'PT409';
  end if;
  if now() < r.starts_at - interval '2 hours' then
    raise exception 'ยังไม่ถึงเวลาจอง (เปิดโต๊ะได้ก่อนเวลาไม่เกิน 2 ชั่วโมง)' using errcode = 'P0001';
  end if;
  v_session := public.open_table_session(
    r.branch_id,
    array(select table_id from public.reservation_tables where reservation_id = r.id),
    r.party, 0, null);
  update public.reservations set status = 'seated', session_id = v_session where id = r.id;
  return v_session;
end $$;

create or replace function public.save_reservation_settings(p_branch uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.id, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่าการจองของสาขานี้' using errcode = 'PT403';
  end if;
  insert into public.reservation_settings as rs (branch_id, tenant_id, enabled, slot_minutes, duration_minutes, open_time,
                                                 last_time, days, max_party, min_lead_minutes, max_days_ahead,
                                                 grace_minutes, note)
  values (p_branch, b.tenant_id, (p_settings ->> 'enabled')::boolean, (p_settings ->> 'slotMinutes')::int,
          (p_settings ->> 'durationMinutes')::int, (p_settings ->> 'openTime')::time, (p_settings ->> 'lastTime')::time,
          array(select jsonb_array_elements_text(p_settings -> 'days')::int), (p_settings ->> 'maxParty')::int,
          (p_settings ->> 'minLeadMinutes')::int, (p_settings ->> 'maxDaysAhead')::int,
          (p_settings ->> 'graceMinutes')::int, nullif(trim(p_settings ->> 'note'), ''))
  on conflict (branch_id) do update set
    enabled = excluded.enabled, slot_minutes = excluded.slot_minutes, duration_minutes = excluded.duration_minutes,
    open_time = excluded.open_time, last_time = excluded.last_time, days = excluded.days,
    max_party = excluded.max_party, min_lead_minutes = excluded.min_lead_minutes,
    max_days_ahead = excluded.max_days_ahead, grace_minutes = excluded.grace_minutes, note = excluded.note,
    updated_at = now();
exception
  when not_null_violation or invalid_text_representation or invalid_datetime_format then
    raise exception 'ข้อมูลการตั้งค่าไม่ครบหรือไม่ถูกต้อง' using errcode = 'P0001';
  when check_violation then
    raise exception 'ค่าที่ตั้งอยู่นอกช่วงที่รับได้' using errcode = 'P0001';
end $$;

-- Retention: names, phones and notes go 90 days after the booking time. Daily purge job (R4).
create or replace function public.purge_reservations() returns int
language sql security definer set search_path = '' as $$
  with gone as (
    update public.reservations set name = null, phone = null, note = null
     where starts_at < now() - interval '90 days' and (name is not null or phone is not null or note is not null)
    returning 1)
  select count(*)::int from gone
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function app.sync_reservation_hold(), app.reservation_settings(uuid),
  app.free_tables(uuid, timestamptz, timestamptz, int, uuid), app.clean_phone(text),
  app.hold_tables(public.reservations, uuid[]), app.booking_problem(public.reservation_settings, text, timestamptz, int),
  app.open_branch(uuid), app.reservation_for_staff(uuid)
  from public, anon;

revoke execute on function public.booking_availability(uuid, date, int),
  public.book_table_online(uuid, timestamptz, int, text, text, text, uuid, text),
  public.reservation_by_token(uuid), public.cancel_reservation_by_token(uuid), public.purge_reservations()
  from public, anon, authenticated;
grant execute on function public.booking_availability(uuid, date, int),
  public.book_table_online(uuid, timestamptz, int, text, text, text, uuid, text),
  public.reservation_by_token(uuid), public.cancel_reservation_by_token(uuid), public.purge_reservations()
  to service_role;

revoke execute on function public.reservation_free_tables(uuid, timestamptz, int),
  public.create_reservation(uuid, timestamptz, int, text, text, uuid[], int, text),
  public.set_reservation_status(uuid, text), public.seat_reservation(uuid),
  public.save_reservation_settings(uuid, jsonb)
  from public, anon;
grant execute on function public.reservation_free_tables(uuid, timestamptz, int),
  public.create_reservation(uuid, timestamptz, int, text, text, uuid[], int, text),
  public.set_reservation_status(uuid, text), public.seat_reservation(uuid),
  public.save_reservation_settings(uuid, jsonb)
  to authenticated;
