-- Staff without email sign in to the branch POS with a PIN (requirement-form
-- item 5).
--
-- A manager registers a device (iPad, POS terminal) to the branch: the device
-- keeps a random secret in an httpOnly cookie and the database stores only
-- its SHA-256. The manager adds PIN staff (an internal account with no real
-- email: pin-<uuid>@pin.local) with a role and a 4-6 digit PIN (bcrypt). On a
-- registered device staff pick their name and type the PIN; the server checks
-- device and PIN here, then opens a normal session for that account, so RLS
-- applies to PIN staff exactly as to everyone else. Five wrong PINs lock the
-- account for five minutes.

create table public.pos_devices (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  branch_id    uuid not null,
  name         text not null check (length(trim(name)) between 1 and 60),
  secret_hash  text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz,
  revoked_by   uuid references auth.users (id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.pos_devices (branch_id) where revoked_at is null;

create table public.staff_pins (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  tenant_id       uuid not null,
  branch_id       uuid not null,
  pin_hash        text not null,
  failed_attempts int  not null default 0,
  locked_until    timestamptz,
  created_by      uuid references auth.users (id),
  updated_at      timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.staff_pins (branch_id);

alter table public.pos_devices enable row level security;
alter table public.staff_pins  enable row level security;
-- No direct access: everything goes through the functions below.
revoke all on public.pos_devices, public.staff_pins from authenticated, anon;

create trigger audit after insert or update or delete on public.pos_devices
  for each row execute function app.audit();

-- PIN rules (mirrors @rm/platform isWeakPin): 4-6 digits, not all the same,
-- not a straight run up or down.
create or replace function app.check_pin(p_pin text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^\d{4,6}$' then
    raise exception 'PIN ต้องเป็นตัวเลข 4-6 หลัก';
  end if;
  if p_pin ~ '^(\d)\1+$' or '0123456789' like '%' || p_pin || '%' or '9876543210' like '%' || p_pin || '%' then
    raise exception 'PIN เดาง่ายเกินไป (เลขซ้ำหรือเรียงกัน)';
  end if;
end $$;

create or replace function app.is_pin_account(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = p_user and u.email like 'pin-%@pin.local')
$$;

-- -----------------------------------------------------------------------------
-- Devices (branch.settings at the branch)
-- -----------------------------------------------------------------------------
create or replace function public.register_pos_device(p_branch uuid, p_name text, p_secret_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_id     uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch and active;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ลงทะเบียนเครื่องของสาขานี้' using errcode = 'PT403';
  end if;
  insert into public.pos_devices (tenant_id, branch_id, name, secret_hash, created_by)
  values (v_tenant, p_branch, trim(p_name), p_secret_hash, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.revoke_pos_device(p_device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.pos_devices;
begin
  select * into d from public.pos_devices where id = p_device;
  if not found or not app.can_at(d.tenant_id, d.branch_id, 'branch.settings') then
    raise exception 'ไม่พบเครื่องนี้' using errcode = 'PT404';
  end if;
  update public.pos_devices set revoked_at = now(), revoked_by = auth.uid() where id = p_device and revoked_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- PIN staff (staff.manage at the branch, roles ranked below the manager's)
-- -----------------------------------------------------------------------------
create or replace function public.add_pin_staff(p_branch uuid, p_user uuid, p_role_key text, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  r        public.roles;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch and active;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'staff.manage') then
    raise exception 'ไม่มีสิทธิ์เพิ่มพนักงานที่สาขานี้' using errcode = 'PT403';
  end if;
  select * into r from public.roles where key = p_role_key;
  if not found or r.scope <> 'branch' then
    raise exception 'ตำแหน่งนี้ใช้กับพนักงานสาขาไม่ได้';
  end if;
  if app.my_rank_at(v_tenant, p_branch) <= r.rank then
    raise exception 'ให้ได้เฉพาะตำแหน่งที่ต่ำกว่าของคุณ' using errcode = 'PT403';
  end if;
  -- Only a fresh internal account: never attach a PIN to a real person's login.
  if not app.is_pin_account(p_user) or exists (select 1 from public.role_assignments where user_id = p_user)
     or exists (select 1 from public.staff_pins where user_id = p_user) then
    raise exception 'บัญชีนี้ใช้เป็นพนักงาน PIN ไม่ได้';
  end if;
  perform app.check_pin(p_pin);

  insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, created_by)
  values (v_tenant, p_user, p_role_key, p_branch, auth.uid());
  insert into public.staff_pins (user_id, tenant_id, branch_id, pin_hash, created_by)
  values (p_user, v_tenant, p_branch, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), auth.uid());
end $$;

create or replace function app.pin_staff_for_manager(p_user uuid) returns public.staff_pins
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.staff_pins;
begin
  select * into s from public.staff_pins where user_id = p_user;
  if not found or not app.can_at(s.tenant_id, s.branch_id, 'staff.manage') then
    raise exception 'ไม่พบพนักงานนี้' using errcode = 'PT404';
  end if;
  return s;
end $$;

create or replace function public.reset_staff_pin(p_user uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.pin_staff_for_manager(p_user);
  perform app.check_pin(p_pin);
  update public.staff_pins
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)),
         failed_attempts = 0, locked_until = null, updated_at = now()
   where user_id = p_user;
end $$;

create or replace function public.remove_pin_staff(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.staff_pins;
begin
  s := app.pin_staff_for_manager(p_user);
  update public.role_assignments set ends_at = now(), ended_reason = 'removed'
   where user_id = p_user and tenant_id = s.tenant_id and (ends_at is null or ends_at > now());
  delete from public.staff_pins where user_id = p_user;
end $$;

-- The manager's view of a branch: PIN staff and registered devices.
create or replace function public.branch_pos_access(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'staff.manage') then
    raise exception 'ไม่มีสิทธิ์' using errcode = 'PT403';
  end if;
  return jsonb_build_object(
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
               'userId', sp.user_id, 'name', coalesce(p.display_name, 'พนักงาน'),
               'roleKey', ra.role_key, 'roleName', r.name,
               'locked', sp.locked_until is not null and sp.locked_until > now()) order by p.display_name)
        from public.staff_pins sp
        join public.role_assignments ra on ra.user_id = sp.user_id and ra.branch_id = sp.branch_id
             and (ra.ends_at is null or ra.ends_at > now())
        join public.roles r on r.key = ra.role_key
        left join public.profiles p on p.user_id = sp.user_id
       where sp.branch_id = p_branch), '[]'),
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'createdAt', d.created_at,
                                          'lastSeenAt', d.last_seen_at) order by d.created_at)
        from public.pos_devices d where d.branch_id = p_branch and d.revoked_at is null), '[]'));
end $$;

-- -----------------------------------------------------------------------------
-- Sign-in (server only: called with the service role after reading the
-- device cookie; never exposed to browsers).
-- -----------------------------------------------------------------------------
create or replace function app.device_by_secret(p_device uuid, p_secret_hash text) returns public.pos_devices
language plpgsql security definer set search_path = '' as $$
declare
  d public.pos_devices;
begin
  select * into d from public.pos_devices
   where id = p_device and secret_hash = p_secret_hash and revoked_at is null;
  if not found then
    raise exception 'เครื่องนี้ยังไม่ได้ลงทะเบียนกับสาขา หรือถูกยกเลิกแล้ว' using errcode = 'PT403';
  end if;
  update public.pos_devices set last_seen_at = now() where id = d.id;
  return d;
end $$;

-- What a registered device shows on its PIN screen.
create or replace function public.pos_device_staff(p_device uuid, p_secret_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.pos_devices;
begin
  d := app.device_by_secret(p_device, p_secret_hash);
  return jsonb_build_object(
    'deviceName', d.name, 'tenantId', d.tenant_id, 'branchId', d.branch_id,
    'branchName', (select name from public.branches where id = d.branch_id),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('userId', sp.user_id, 'name', coalesce(p.display_name, 'พนักงาน'),
                                          'roleName', r.name, 'avatarPath', p.avatar_path) order by p.display_name)
        from public.staff_pins sp
        join public.role_assignments ra on ra.user_id = sp.user_id and ra.branch_id = sp.branch_id
             and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
        join public.roles r on r.key = ra.role_key
        left join public.profiles p on p.user_id = sp.user_id
       where sp.branch_id = d.branch_id), '[]'));
end $$;

-- Check a PIN on a registered device. Returns the account's internal email
-- (for the server to open a session) and where to send the user.
create or replace function public.pos_pin_check(p_device uuid, p_secret_hash text, p_user uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.pos_devices;
  s public.staff_pins;
begin
  d := app.device_by_secret(p_device, p_secret_hash);
  select * into s from public.staff_pins where user_id = p_user and branch_id = d.branch_id for update;
  if not found or not exists (
    select 1 from public.role_assignments ra
     where ra.user_id = p_user and ra.branch_id = d.branch_id
       and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())) then
    raise exception 'ไม่พบพนักงานนี้ที่สาขา' using errcode = 'PT404';
  end if;
  if s.locked_until is not null and s.locked_until > now() then
    raise exception 'ใส่ PIN ผิดหลายครั้ง ลองใหม่หลัง % น.', to_char(s.locked_until at time zone 'Asia/Bangkok', 'HH24:MI')
      using errcode = 'PT403';
  end if;

  if s.pin_hash <> extensions.crypt(coalesce(p_pin, ''), s.pin_hash) then
    update public.staff_pins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' end
     where user_id = p_user;
    return jsonb_build_object('ok', false, 'attemptsLeft', greatest(0, 4 - s.failed_attempts));
  end if;

  update public.staff_pins set failed_attempts = 0, locked_until = null where user_id = p_user;
  return jsonb_build_object('ok', true, 'email', (select email from auth.users where id = p_user),
                            'tenantId', d.tenant_id, 'branchId', d.branch_id);
end $$;

revoke execute on function app.check_pin, app.is_pin_account, app.pin_staff_for_manager, app.device_by_secret
  from public, anon, authenticated;
revoke execute on function public.register_pos_device, public.revoke_pos_device, public.add_pin_staff,
  public.reset_staff_pin, public.remove_pin_staff, public.branch_pos_access,
  public.pos_device_staff, public.pos_pin_check from public, anon;
grant execute on function public.register_pos_device, public.revoke_pos_device, public.add_pin_staff,
  public.reset_staff_pin, public.remove_pin_staff, public.branch_pos_access to authenticated;
revoke execute on function public.pos_device_staff, public.pos_pin_check from authenticated;
grant execute on function public.pos_device_staff, public.pos_pin_check to service_role;
