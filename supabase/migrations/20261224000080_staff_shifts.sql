-- Shift schedule, clocking in and out on a registered shop device, and what labour costs next to sales.
--
-- Wages are private: a person's rate is shown and changed only by someone ranked above them at the
-- branch, and nobody corrects their own hours. Every table is read and written through functions.

-- Someone else, ranked below the caller at this branch.
create function app.outranks_at(p_tenant uuid, p_branch uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user <> (select auth.uid()) and coalesce(app.my_rank_at(p_tenant, p_branch), 0) > coalesce((
    select max(r.rank) from public.role_assignments ra join public.roles r on r.key = ra.role_key
     where ra.user_id = p_user and ra.tenant_id = p_tenant and (ra.branch_id = p_branch or ra.branch_id is null)
       and (ra.ends_at is null or ra.ends_at > now())), 0)
$$;

create function app.branch_for_shifts(p_branch uuid) returns public.branches
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'shift.manage') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  return b;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Schedule.
-- ---------------------------------------------------------------------------
create table public.staff_shifts (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  branch_id     uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  break_minutes int not null default 0 check (break_minutes between 0 and 240),
  note          text not null default '' check (char_length(note) <= 200),
  created_by    uuid references auth.users (id) on delete set null,
  updated_at    timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  check (ends_at > starts_at and ends_at <= starts_at + interval '16 hours'),
  check (break_minutes < extract(epoch from ends_at - starts_at) / 60),
  constraint staff_shifts_no_overlap exclude using gist (tenant_id with =, user_id with =, tstzrange(starts_at, ends_at) with &&)
);
create index on public.staff_shifts (branch_id, tenant_id, starts_at);
create index on public.staff_shifts (user_id, starts_at);
create index on public.staff_shifts (created_by) where created_by is not null;
alter table public.staff_shifts enable row level security;
revoke all on public.staff_shifts from anon, authenticated;

create function public.save_staff_shift(p_branch uuid, p_id uuid, p_user uuid, p_date date, p_start time, p_end time,
                                        p_break int, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b        public.branches := app.branch_for_shifts(p_branch);
  v_starts timestamptz := (p_date + p_start) at time zone b.timezone;
  -- An end at or before the start is on the next day.
  v_ends   timestamptz := (p_date + p_end + case when p_end <= p_start then interval '1 day' else interval '0' end) at time zone b.timezone;
  v_id     uuid;
begin
  if not exists (select 1 from public.role_assignments ra
                  where ra.user_id = p_user and ra.branch_id = b.id
                    -- Someone may have worked here before being added to the system; a loan has real dates.
                    and (ra.kind = 'permanent' or ra.starts_at < v_ends) and (ra.ends_at is null or ra.ends_at > v_starts)) then
    raise exception 'พนักงานคนนี้ไม่ได้อยู่สาขานี้ในวันที่เลือก' using errcode = 'P0001';
  end if;
  if v_ends - v_starts > interval '16 hours' then
    raise exception 'กะยาวได้ไม่เกิน 16 ชั่วโมง' using errcode = 'P0001';
  end if;
  if p_break is null or p_break < 0 or p_break > 240 or p_break * interval '1 minute' >= v_ends - v_starts then
    raise exception 'เวลาพักต้องสั้นกว่ากะ และไม่เกิน 240 นาที' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.staff_shifts (tenant_id, branch_id, user_id, starts_at, ends_at, break_minutes, note, created_by)
    values (b.tenant_id, b.id, p_user, v_starts, v_ends, p_break, trim(coalesce(p_note, '')), auth.uid()) returning id into v_id;
  else
    update public.staff_shifts set user_id = p_user, starts_at = v_starts, ends_at = v_ends, break_minutes = p_break,
           note = trim(coalesce(p_note, '')), updated_at = now()
     where id = p_id and branch_id = b.id returning id into v_id;
    if v_id is null then
      raise exception 'ไม่พบกะนี้' using errcode = 'PT404';
    end if;
  end if;
  return v_id;
exception when exclusion_violation then
  raise exception 'พนักงานคนนี้มีกะอื่นในเวลานี้แล้ว' using errcode = 'P0001';
end $$;

create function public.delete_staff_shift(p_branch uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_shifts(p_branch);
begin
  delete from public.staff_shifts where id = p_id and branch_id = b.id;
  if not found then
    raise exception 'ไม่พบกะนี้' using errcode = 'PT404';
  end if;
end $$;

-- The week before p_week (its first day) again, same people and times. What would overlap, and people
-- who no longer work here, are left out. Returns how many shifts were added.
create function public.copy_shift_week(p_branch uuid, p_week date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_shifts(p_branch);
  s record;
  n int := 0;
begin
  for s in
    select x.*, (x.starts_at at time zone b.timezone + interval '7 days') at time zone b.timezone as new_start,
           (x.ends_at at time zone b.timezone + interval '7 days') at time zone b.timezone as new_end
      from public.staff_shifts x
     where x.branch_id = b.id and x.starts_at >= (p_week - 7)::timestamp at time zone b.timezone
       and x.starts_at < p_week::timestamp at time zone b.timezone
     order by x.starts_at
  loop
    if exists (select 1 from public.role_assignments ra
                where ra.user_id = s.user_id and ra.branch_id = b.id
                  and (ra.kind = 'permanent' or ra.starts_at < s.new_end) and (ra.ends_at is null or ra.ends_at > s.new_start)) then
      insert into public.staff_shifts (tenant_id, branch_id, user_id, starts_at, ends_at, break_minutes, note, created_by)
      values (b.tenant_id, b.id, s.user_id, s.new_start, s.new_end, s.break_minutes, s.note, auth.uid())
      on conflict do nothing;
      if found then n := n + 1; end if;
    end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Hours worked.
-- ---------------------------------------------------------------------------
create table public.staff_time_entries (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  branch_id     uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  shift_id      uuid references public.staff_shifts (id) on delete set null,
  clock_in      timestamptz not null default now(),
  clock_out     timestamptz,
  break_minutes int not null default 0 check (break_minutes between 0 and 240),
  -- Never clocked out: no hours until a manager puts the time in.
  missed_out    boolean not null default false,
  device_id     uuid references public.pos_devices (id) on delete set null,
  edited_by     uuid references auth.users (id) on delete set null,
  edited_at     timestamptz,
  edit_reason   text check (char_length(edit_reason) <= 200),
  voided_at     timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  check (clock_out is null or (clock_out >= clock_in and clock_out <= clock_in + interval '24 hours')),
  -- An open entry runs to infinity, so nobody is clocked in twice.
  constraint staff_time_entries_no_overlap exclude using gist
    (tenant_id with =, user_id with =, tstzrange(clock_in, clock_out) with &&) where (voided_at is null)
);
create index on public.staff_time_entries (branch_id, tenant_id, clock_in);
create index on public.staff_time_entries (user_id, clock_in desc);
create index on public.staff_time_entries (shift_id) where shift_id is not null;
create index on public.staff_time_entries (device_id) where device_id is not null;
create index on public.staff_time_entries (edited_by) where edited_by is not null;
alter table public.staff_time_entries enable row level security;
revoke all on public.staff_time_entries from anon, authenticated;
create trigger audit after insert on public.staff_time_entries for each row when (new.edited_at is not null) execute function app.audit();
create trigger audit_edit after update on public.staff_time_entries for each row
  when (new.edited_at is distinct from old.edited_at) execute function app.audit();

-- Paid minutes; someone still working counts up to now, but not once it is clear they forgot to clock out.
create function app.worked_minutes(p_in timestamptz, p_out timestamptz, p_break int) returns numeric
language sql stable set search_path = '' as $$
  select case when p_out is null and p_in < now() - interval '16 hours' then 0
              else greatest(0, extract(epoch from coalesce(p_out, now()) - p_in) / 60 - p_break) end
$$;

create function app.shift_near(p_branch uuid, p_user uuid, p_at timestamptz) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.staff_shifts
   where branch_id = p_branch and user_id = p_user and p_at >= starts_at - interval '3 hours' and p_at < ends_at
   order by abs(extract(epoch from starts_at - p_at)) limit 1
$$;

-- A person's coming shifts, shown after clocking: staff who only have a PIN see their plan there.
create function app.coming_shifts(p_tenant uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'branch', s.name, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
                                               'breakMinutes', s.break_minutes, 'note', s.note) order by s.starts_at), '[]')
    from (select x.*, b.name from public.staff_shifts x join public.branches b on b.id = x.branch_id
           where x.user_id = p_user and (p_tenant is null or x.tenant_id = p_tenant) and x.ends_at > now() and x.starts_at < now() + interval '15 days'
           order by x.starts_at limit 30) s
$$;

-- Clock in or out on a device registered to the branch. The server calls it after checking the
-- person's PIN or their own session, so it is not open to signed-in users.
create function public.staff_clock(p_device uuid, p_secret_hash text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d       public.pos_devices := app.device_by_secret(p_device, p_secret_hash);
  e       public.staff_time_entries;
  v_break int := 0;
  v_missed boolean := false;
begin
  if not exists (select 1 from public.role_assignments ra
                  where ra.user_id = p_user and ra.branch_id = d.branch_id
                    and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())) then
    raise exception 'ไม่พบพนักงานนี้ที่สาขา' using errcode = 'PT404';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_clock:' || p_user, 0));
  select * into e from public.staff_time_entries
   where user_id = p_user and tenant_id = d.tenant_id and clock_out is null and voided_at is null;
  if found and e.clock_in < now() - interval '16 hours' then
    update public.staff_time_entries set clock_out = clock_in, missed_out = true where id = e.id;
    v_missed := true;
    e := null;
  end if;

  if e.id is null then
    -- A second tap right after leaving is the same tap.
    select * into e from public.staff_time_entries
     where user_id = p_user and tenant_id = d.tenant_id and voided_at is null and not missed_out and clock_out > now() - interval '1 minute'
     order by clock_out desc limit 1;
    if e.id is not null then
      return jsonb_build_object('status', 'out', 'clockIn', e.clock_in, 'clockOut', e.clock_out,
                                'minutes', floor(app.worked_minutes(e.clock_in, e.clock_out, e.break_minutes)), 'missed', false, 'shifts', app.coming_shifts(d.tenant_id, p_user));
    end if;
    insert into public.staff_time_entries (tenant_id, branch_id, user_id, shift_id, device_id)
    values (d.tenant_id, d.branch_id, p_user, app.shift_near(d.branch_id, p_user, now()), d.id) returning * into e;
    return jsonb_build_object('status', 'in', 'clockIn', e.clock_in, 'clockOut', null, 'minutes', 0, 'missed', v_missed, 'shifts', app.coming_shifts(d.tenant_id, p_user));
  end if;

  if e.branch_id <> d.branch_id then
    raise exception 'ยังลงเวลาอยู่ที่สาขา% ลงเวลาออกที่นั่นก่อน', (select name from public.branches where id = e.branch_id) using errcode = 'P0001';
  end if;
  if e.clock_in > now() - interval '1 minute' then
    return jsonb_build_object('status', 'in', 'clockIn', e.clock_in, 'clockOut', null, 'minutes', 0, 'missed', false, 'shifts', app.coming_shifts(d.tenant_id, p_user));
  end if;
  -- The shift's break, once, when they worked longer than it.
  select s.break_minutes into v_break from public.staff_shifts s
   where s.id = e.shift_id and now() - e.clock_in > s.break_minutes * interval '1 minute'
     and not exists (select 1 from public.staff_time_entries o where o.shift_id = s.id and o.break_minutes > 0 and o.voided_at is null);
  update public.staff_time_entries set clock_out = now(), break_minutes = coalesce(v_break, 0) where id = e.id returning * into e;
  return jsonb_build_object('status', 'out', 'clockIn', e.clock_in, 'clockOut', e.clock_out,
                            'minutes', floor(app.worked_minutes(e.clock_in, e.clock_out, e.break_minutes)), 'missed', false, 'shifts', app.coming_shifts(d.tenant_id, p_user));
end $$;

-- A manager adds or corrects hours, with a reason. Never their own.
create function public.save_time_entry(p_branch uuid, p_id uuid, p_user uuid, p_in timestamptz, p_out timestamptz,
                                       p_break int, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b      public.branches := app.branch_for_shifts(p_branch);
  v_user uuid := p_user;
  v_id   uuid;
begin
  if p_id is not null then
    select user_id into v_user from public.staff_time_entries where id = p_id and branch_id = b.id and voided_at is null;
    if not found then
      raise exception 'ไม่พบเวลางานนี้' using errcode = 'PT404';
    end if;
  elsif not exists (select 1 from public.role_assignments where user_id = v_user and branch_id = b.id) then
    raise exception 'ไม่พบพนักงานนี้ที่สาขา' using errcode = 'PT404';
  end if;
  if not app.outranks_at(b.tenant_id, b.id, v_user) then
    raise exception 'แก้เวลางานของตัวเองหรือคนที่ตำแหน่งเท่ากันไม่ได้ ให้เจ้าของหรือผู้จัดการแบรนด์แก้' using errcode = 'PT403';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'ใส่เหตุผลอย่างน้อย 3 ตัวอักษร' using errcode = 'P0001';
  end if;
  if p_in is null or p_out is null or p_out <= p_in or p_out > p_in + interval '16 hours' or p_out > now() then
    raise exception 'เวลาออกต้องหลังเวลาเข้า ไม่เกิน 16 ชั่วโมง และไม่อยู่ในอนาคต' using errcode = 'P0001';
  end if;
  if p_break is null or p_break < 0 or p_break > 240 or p_break * interval '1 minute' >= p_out - p_in then
    raise exception 'เวลาพักต้องสั้นกว่าเวลาทำงาน และไม่เกิน 240 นาที' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.staff_time_entries (tenant_id, branch_id, user_id, shift_id, clock_in, clock_out, break_minutes, edited_by, edited_at, edit_reason)
    values (b.tenant_id, b.id, v_user, app.shift_near(b.id, v_user, p_in), p_in, p_out, p_break, auth.uid(), clock_timestamp(), trim(p_reason))
    returning id into v_id;
  else
    update public.staff_time_entries
       set clock_in = p_in, clock_out = p_out, break_minutes = p_break, missed_out = false, shift_id = app.shift_near(b.id, v_user, p_in),
           edited_by = auth.uid(), edited_at = clock_timestamp(), edit_reason = trim(p_reason)
     where id = p_id returning id into v_id;
  end if;
  return v_id;
exception when exclusion_violation then
  raise exception 'ทับกับเวลางานอื่นของคนนี้' using errcode = 'P0001';
end $$;

create function public.void_time_entry(p_branch uuid, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b      public.branches := app.branch_for_shifts(p_branch);
  v_user uuid;
begin
  select user_id into v_user from public.staff_time_entries where id = p_id and branch_id = b.id and voided_at is null;
  if not found then
    raise exception 'ไม่พบเวลางานนี้' using errcode = 'PT404';
  end if;
  if not app.outranks_at(b.tenant_id, b.id, v_user) then
    raise exception 'ลบเวลางานของตัวเองหรือคนที่ตำแหน่งเท่ากันไม่ได้' using errcode = 'PT403';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'ใส่เหตุผลอย่างน้อย 3 ตัวอักษร' using errcode = 'P0001';
  end if;
  update public.staff_time_entries set voided_at = now(), edited_by = auth.uid(), edited_at = clock_timestamp(), edit_reason = trim(p_reason) where id = p_id;
end $$;

-- One week of the branch: people, shifts and hours.
create function public.branch_shift_week(p_branch uuid, p_week date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b       public.branches := app.branch_for_shifts(p_branch);
  v_from  timestamptz := p_week::timestamp at time zone b.timezone;
  v_until timestamptz := (p_week + 7)::timestamp at time zone b.timezone;
begin
  return jsonb_build_object(
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('userId', x.user_id, 'name', coalesce(p.display_name, 'พนักงาน'), 'roleName', x.role_name,
                                          'editable', app.outranks_at(b.tenant_id, b.id, x.user_id)) order by x.rank desc nulls last, p.display_name, x.user_id)
        from (
          select u.user_id, max(r.rank) as rank, (array_agg(r.name order by r.rank desc) filter (where r.name is not null))[1] as role_name
            from (select user_id from public.role_assignments
                   where branch_id = b.id and starts_at < v_until and (ends_at is null or ends_at > greatest(v_from, least(now(), v_until)))
                  union select user_id from public.staff_shifts where branch_id = b.id and starts_at >= v_from and starts_at < v_until
                  union select user_id from public.staff_time_entries where branch_id = b.id and voided_at is null and clock_in >= v_from and clock_in < v_until) u
            left join public.role_assignments ra on ra.user_id = u.user_id and ra.branch_id = b.id
            left join public.roles r on r.key = ra.role_key
           group by u.user_id) x
        left join public.profiles p on p.user_id = x.user_id), '[]'),
    'shifts', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'userId', s.user_id, 'day', (s.starts_at at time zone b.timezone)::date,
                                          'startsAt', s.starts_at, 'endsAt', s.ends_at, 'breakMinutes', s.break_minutes, 'note', s.note) order by s.starts_at)
        from public.staff_shifts s where s.branch_id = b.id and s.starts_at >= v_from and s.starts_at < v_until), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'userId', e.user_id, 'shiftId', e.shift_id, 'day', (e.clock_in at time zone b.timezone)::date,
                                          'clockIn', e.clock_in, 'clockOut', case when not e.missed_out then e.clock_out end,
                                          'breakMinutes', e.break_minutes, 'minutes', floor(app.worked_minutes(e.clock_in, e.clock_out, e.break_minutes)),
                                          'missedOut', e.missed_out or (e.clock_out is null and e.clock_in < now() - interval '16 hours'),
                                          'editReason', e.edit_reason,
                                          'editedBy', (select display_name from public.profiles where user_id = e.edited_by)) order by e.clock_in)
        from public.staff_time_entries e where e.branch_id = b.id and e.voided_at is null and e.clock_in >= v_from and e.clock_in < v_until), '[]'));
end $$;

-- Someone's own shifts and hours, at every shop they work for.
create function public.my_work() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'staff', exists (select 1 from public.role_assignments where user_id = auth.uid() and branch_id is not null and (ends_at is null or ends_at > now())),
    'shifts', app.coming_shifts(null, auth.uid()),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'branch', b.name, 'clockIn', e.clock_in, 'clockOut', case when not e.missed_out then e.clock_out end,
                                          'minutes', floor(app.worked_minutes(e.clock_in, e.clock_out, e.break_minutes)),
                                          'missedOut', e.missed_out or (e.clock_out is null and e.clock_in < now() - interval '16 hours'),
                                          'edited', e.edited_at is not null) order by e.clock_in desc)
        from public.staff_time_entries e join public.branches b on b.id = e.branch_id
       where e.user_id = auth.uid() and e.voided_at is null and e.clock_in > now() - interval '31 days'), '[]'))
$$;

-- ---------------------------------------------------------------------------
-- 3. Wages and what labour costs.
-- ---------------------------------------------------------------------------
create table public.staff_wages (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null,
  branch_id      uuid not null,
  user_id        uuid not null references auth.users (id) on delete cascade,
  kind           text not null check (kind in ('hourly', 'daily', 'monthly')),
  rate           numeric(12,2) not null check (rate > 0 and rate <= 1000000),
  effective_from date not null,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  unique (branch_id, user_id, effective_from)
);
comment on table public.staff_wages is 'What a person is paid at a branch from a day on. A raise is a new row, so past days keep their cost.';
create index on public.staff_wages (branch_id, tenant_id);
create index on public.staff_wages (user_id, tenant_id);
create index on public.staff_wages (created_by) where created_by is not null;
alter table public.staff_wages enable row level security;
revoke all on public.staff_wages from anon, authenticated;
create trigger audit after insert or update or delete on public.staff_wages for each row execute function app.audit();

-- p_rate null takes back the wage that starts on that day.
create function public.set_staff_wage(p_branch uuid, p_user uuid, p_kind text, p_rate numeric, p_from date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_shifts(p_branch);
begin
  if not exists (select 1 from public.role_assignments where user_id = p_user and branch_id = b.id) then
    raise exception 'ไม่พบพนักงานนี้ที่สาขา' using errcode = 'PT404';
  end if;
  if not app.outranks_at(b.tenant_id, b.id, p_user) then
    raise exception 'ตั้งค่าแรงของตัวเองหรือคนที่ตำแหน่งเท่ากันไม่ได้' using errcode = 'PT403';
  end if;
  if p_from is null then
    raise exception 'เลือกวันที่เริ่มใช้' using errcode = 'P0001';
  end if;
  if p_rate is null then
    delete from public.staff_wages where branch_id = b.id and user_id = p_user and effective_from = p_from;
    return;
  end if;
  insert into public.staff_wages (tenant_id, branch_id, user_id, kind, rate, effective_from, created_by)
  values (b.tenant_id, b.id, p_user, p_kind, p_rate, p_from, auth.uid())
  on conflict (branch_id, user_id, effective_from) do update set kind = excluded.kind, rate = excluded.rate, created_by = excluded.created_by;
end $$;

-- Per person and day: minutes and cost. Hourly pays the minutes, daily pays a day with any work, and
-- monthly spreads over every day of the month the person is on the branch's staff. Someone on loan
-- without a wage here costs their own branch's hourly or daily rate; a monthly wage stays with that branch.
create function app.labour_days(p_branch uuid, p_from date, p_to date)
returns table (user_id uuid, day date, minutes numeric, cost numeric, known boolean)
language sql stable security definer set search_path = '' as $$
  with b as (select * from public.branches where id = p_branch),
  worked as (
    select e.user_id, (e.clock_in at time zone b.timezone)::date as day, sum(app.worked_minutes(e.clock_in, e.clock_out, e.break_minutes)) as minutes
      from public.staff_time_entries e join b on b.id = e.branch_id
     where e.voided_at is null and e.clock_in >= p_from::timestamp at time zone b.timezone and e.clock_in < (p_to + 1)::timestamp at time zone b.timezone
     group by 1, 2
  ), salaried as (
    select distinct w.user_id, d::date as day
      from b
      join public.staff_wages w on w.branch_id = b.id
      cross join lateral generate_series(greatest(p_from, w.effective_from), least(p_to, (now() at time zone b.timezone)::date), interval '1 day') d
     where w.kind = 'monthly'
       and exists (select 1 from public.role_assignments ra
                    where ra.user_id = w.user_id and ra.branch_id = b.id
                      and (ra.kind = 'permanent' or (ra.starts_at at time zone b.timezone)::date <= d::date)
                      and (ra.ends_at is null or ra.ends_at > d at time zone b.timezone))
  ), days as (
    select coalesce(w.user_id, s.user_id) as user_id, coalesce(w.day, s.day) as day, coalesce(w.minutes, 0) as minutes
      from worked w full join salaried s on s.user_id = w.user_id and s.day = w.day
  )
  select x.user_id, x.day, x.minutes,
         case when g.kind = 'hourly' then x.minutes / 60 * g.rate
              when g.kind = 'daily' then case when x.minutes > 0 then g.rate else 0 end
              when g.kind = 'monthly' and g.here then g.rate / extract(day from date_trunc('month', x.day) + interval '1 month - 1 day')
              else 0 end,
         g.kind is not null
    from days x cross join b
    left join lateral (
      select w.kind, w.rate, w.branch_id = p_branch as here from public.staff_wages w
       where w.user_id = x.user_id and w.tenant_id = b.tenant_id and w.effective_from <= x.day
       order by (w.branch_id = p_branch) desc, w.effective_from desc limit 1) g on true
   -- A monthly wage that has since changed to another kind has no cost on a day without work.
   where x.minutes > 0 or (g.kind = 'monthly' and g.here)
$$;

create function public.branch_labour(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_shifts(p_branch);
  d record;
begin
  select * into d from app.report_days(p_branch, p_from, p_to, 92);
  return (
    with l as materialized (select * from app.labour_days(p_branch, p_from, p_to)),
    sold as (
      select (closed_at at time zone d.tz)::date as day, sum(total - vat) as sales from public.bills
       where branch_id = p_branch and status = 'paid' and closed_at >= d.since and closed_at < d.until group by 1
    ), per_day as (select day, sum(minutes) as minutes, sum(cost) as cost, bool_and(known) as known from l group by day),
    people as (
      select user_id from l
      union select ra.user_id from public.role_assignments ra where ra.branch_id = p_branch and (ra.ends_at is null or ra.ends_at > now())
    ), per_person as (
      select p.user_id, coalesce(sum(l.minutes), 0) as minutes, coalesce(sum(l.cost), 0) as cost, count(*) filter (where l.minutes > 0) as days,
             coalesce(bool_and(l.known), true) as known, app.outranks_at(b.tenant_id, b.id, p.user_id) as visible
        from people p left join l on l.user_id = p.user_id group by p.user_id
    )
    select jsonb_build_object(
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', g::date, 'minutes', floor(coalesce(x.minutes, 0)), 'cost', round(coalesce(x.cost, 0), 2),
                                                            'sales', round(coalesce(s.sales, 0), 2), 'known', coalesce(x.known, true)) order by g)
                          from generate_series(p_from, p_to, interval '1 day') g
                          left join per_day x on x.day = g::date left join sold s on s.day = g::date), '[]'),
      'people', coalesce((select jsonb_agg(jsonb_build_object('userId', x.user_id, 'name', coalesce(pr.display_name, 'พนักงาน'), 'minutes', floor(x.minutes),
                                                              'days', x.days, 'known', x.known, 'visible', x.visible,
                                                              'cost', case when x.visible then round(x.cost, 2) end,
                                                              'wage', case when x.visible then (
                                                                select jsonb_build_object('kind', w.kind, 'rate', w.rate, 'from', w.effective_from) from public.staff_wages w
                                                                 where w.branch_id = b.id and w.user_id = x.user_id order by w.effective_from desc limit 1) end)
                                           order by x.minutes desc, pr.display_name, x.user_id)
                            from per_person x left join public.profiles pr on pr.user_id = x.user_id), '[]')));
end $$;

-- Wage and working-time records are kept two years (docs/privacy/data-retention.md).
create function public.purge_staff_time() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  delete from public.staff_time_entries where clock_in < now() - interval '2 years';
  get diagnostics n = row_count;
  delete from public.staff_shifts where ends_at < now() - interval '2 years';
  return n;
end $$;

revoke execute on function app.outranks_at, app.branch_for_shifts, app.worked_minutes, app.shift_near, app.coming_shifts, app.labour_days from public, anon, authenticated;
revoke execute on function public.staff_clock, public.purge_staff_time from public, anon, authenticated;
grant execute on function public.staff_clock, public.purge_staff_time to service_role;
revoke execute on function public.save_staff_shift, public.delete_staff_shift, public.copy_shift_week, public.save_time_entry, public.void_time_entry,
  public.branch_shift_week, public.my_work, public.set_staff_wage, public.branch_labour from public, anon;
grant execute on function public.save_staff_shift, public.delete_staff_shift, public.copy_shift_week, public.save_time_entry, public.void_time_entry,
  public.branch_shift_week, public.my_work, public.set_staff_wage, public.branch_labour to authenticated;
