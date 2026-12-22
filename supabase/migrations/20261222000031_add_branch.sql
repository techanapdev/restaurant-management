-- Owners add, rename and deactivate/reactivate branches themselves.
--
-- Until now a shop got its one branch in create_tenant and nothing else could
-- add one. These functions let a brand-wide `branch.manage` holder (owner,
-- brand manager) manage branches within the plan's quota
-- (coalesce(tenants.branch_quota_override, plans.branch_quota) active branches).
--
-- A new branch copies the working defaults of the shop's first branch:
--   * settings.billing (VAT, service charge), settings.payTiming, settings.qr, timezone;
--   * the kitchen stations (key + name, shown on screen; printers are per-branch
--     hardware, so they are not copied).
-- Not copied: payout details (settings.payment, guarded by its own trigger and
-- set per branch on the payout page), tax branch details (settings.tax: each
-- branch has its own registered address/branch number), the receipt printer and
-- theme overrides. Menu items need nothing: with no branch override an item is
-- sold at its brand price. Tables and floor areas are drawn in the floor editor
-- (create_tenant does not make any either).
--
-- Deactivating is refused for the last active branch and while the branch has
-- open tables or bills. That rule is a trigger, so it holds whatever path the
-- write takes (the table's update policy also lets branch.settings holders write).

-- -----------------------------------------------------------------------------
-- Quota
-- -----------------------------------------------------------------------------
-- Active branches allowed for a tenant, used now, and the plan name.
create or replace function app.branch_quota_of(p_tenant uuid)
returns table (quota int, used int, plan_name text)
language sql stable security definer set search_path = '' as $$
  select coalesce(t.branch_quota_override, p.branch_quota),
         (select count(*)::int from public.branches b where b.tenant_id = t.id and b.active),
         p.name
    from public.tenants t join public.plans p on p.key = t.plan_key
   where t.id = p_tenant
$$;
revoke execute on function app.branch_quota_of from public, anon, authenticated;

create or replace function app.assert_branch_room(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q record;
begin
  -- Serialise concurrent adds/reactivations for this shop so the count holds.
  perform 1 from public.tenants where id = p_tenant for update;
  select * into q from app.branch_quota_of(p_tenant);
  if q.used >= q.quota then
    raise exception 'ใช้ครบ % สาขาตามแพ็กเกจ % แล้ว ติดต่อทีมงานเพื่อเพิ่มจำนวนสาขา', q.quota, q.plan_name
      using errcode = 'P0001';
  end if;
end $$;
revoke execute on function app.assert_branch_room from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Deactivation guard (every path)
-- -----------------------------------------------------------------------------
create or replace function app.guard_branch_deactivate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.branches b
                  where b.tenant_id = new.tenant_id and b.active and b.id <> new.id) then
    raise exception 'ต้องมีสาขาที่เปิดใช้อย่างน้อย 1 สาขา' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.table_sessions s where s.branch_id = new.id and s.status <> 'closed') then
    raise exception 'สาขานี้ยังมีโต๊ะที่เปิดอยู่ เช็กบิลและปิดโต๊ะให้หมดก่อนปิดสาขา' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bills b where b.branch_id = new.id and b.status = 'open') then
    raise exception 'สาขานี้ยังมีบิลที่ยังไม่ปิด ปิดบิลให้หมดก่อนปิดสาขา' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function app.guard_branch_deactivate from public, anon, authenticated;

create trigger branches_guard_deactivate before update of active on public.branches
  for each row when (old.active and not new.active)
  execute function app.guard_branch_deactivate();

-- -----------------------------------------------------------------------------
-- Shared checks
-- -----------------------------------------------------------------------------
create or replace function app.assert_branch_manager(p_tenant uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('branch.manage')) then
    raise exception 'เฉพาะเจ้าของร้านหรือผู้จัดการแบรนด์จัดการสาขาได้' using errcode = 'PT403';
  end if;
end $$;
revoke execute on function app.assert_branch_manager from public, anon, authenticated;

create or replace function app.clean_branch_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if v = '' then
    raise exception 'ต้องใส่ชื่อสาขา' using errcode = 'P0001';
  end if;
  if length(v) > 80 then
    raise exception 'ชื่อสาขายาวเกิน 80 ตัวอักษร' using errcode = 'P0001';
  end if;
  return v;
end $$;
revoke execute on function app.clean_branch_name from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Overview for the branches page
-- -----------------------------------------------------------------------------
create or replace function public.branch_admin_overview(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q record;
begin
  perform app.assert_branch_manager(p_tenant);
  select * into q from app.branch_quota_of(p_tenant);
  return jsonb_build_object(
    'quota', jsonb_build_object('used', q.used, 'limit', q.quota, 'plan', q.plan_name),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name, 'code', b.code, 'address', b.address, 'active', b.active,
               'createdAt', b.created_at,
               'openTables', (select count(*) from public.table_sessions s
                               where s.branch_id = b.id and s.status <> 'closed'),
               'openBills', (select count(*) from public.bills x where x.branch_id = b.id and x.status = 'open')
             ) order by b.active desc, b.created_at, b.id)
        from public.branches b where b.tenant_id = p_tenant
    ), '[]'));
end $$;

-- -----------------------------------------------------------------------------
-- Create
-- -----------------------------------------------------------------------------
create or replace function public.create_branch(
  p_tenant uuid, p_name text, p_code text default null, p_address text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name    text := app.clean_branch_name(p_name);
  v_code    text := nullif(upper(trim(coalesce(p_code, ''))), '');
  v_address text := nullif(left(trim(coalesce(p_address, '')), 300), '');
  src       public.branches;
  tpl       public.shop_templates;
  v_branch  uuid;
  n         int;
begin
  perform app.assert_branch_manager(p_tenant);
  perform app.assert_branch_room(p_tenant);

  if v_code is not null then
    if v_code !~ '^[A-Z0-9_-]{1,20}$' then
      raise exception 'รหัสสาขาใช้ได้เฉพาะ A-Z 0-9 - _ ไม่เกิน 20 ตัว' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.branches where tenant_id = p_tenant and upper(code) = v_code) then
      raise exception 'รหัสสาขา % มีอยู่แล้ว' , v_code using errcode = 'P0001';
    end if;
  else
    -- B02, B03, ... skipping codes already taken.
    select count(*)::int + 1 into n from public.branches where tenant_id = p_tenant;
    loop
      v_code := 'B' || lpad(n::text, 2, '0');
      exit when not exists (select 1 from public.branches where tenant_id = p_tenant and upper(code) = v_code);
      n := n + 1;
    end loop;
  end if;

  -- The shop's first branch (the one create_tenant made), preferring an active one.
  select * into src from public.branches
   where tenant_id = p_tenant order by active desc, created_at, id limit 1;
  select st.* into tpl from public.shop_templates st
    join public.tenants t on t.business_type = st.business_type where t.id = p_tenant;

  insert into public.branches (tenant_id, name, code, address, timezone, settings)
  values (p_tenant, v_name, v_code, v_address, coalesce(src.timezone, 'Asia/Bangkok'),
          coalesce(tpl.branch_settings, '{}')
          || jsonb_strip_nulls(jsonb_build_object(
               'billing', src.settings -> 'billing',
               'payTiming', src.settings -> 'payTiming',
               'qr', src.settings -> 'qr')))
  returning id into v_branch;

  if exists (select 1 from public.kitchen_stations where branch_id = src.id) then
    insert into public.kitchen_stations (tenant_id, branch_id, key, name, output)
    select p_tenant, v_branch, ks.key, ks.name, 'screen'
      from public.kitchen_stations ks where ks.branch_id = src.id;
  elsif tpl.stations is not null then
    insert into public.kitchen_stations (tenant_id, branch_id, key, name, output)
    select p_tenant, v_branch, s ->> 'key', s ->> 'name', 'screen'
      from jsonb_array_elements(tpl.stations) s;
  end if;

  return jsonb_build_object('id', v_branch, 'code', v_code, 'name', v_name);
end $$;

-- -----------------------------------------------------------------------------
-- Rename / address
-- -----------------------------------------------------------------------------
create or replace function public.update_branch(p_branch uuid, p_name text, p_address text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches;
  v_name text := app.clean_branch_name(p_name);
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  perform app.assert_branch_manager(b.tenant_id);
  update public.branches
     set name = v_name, address = nullif(left(trim(coalesce(p_address, '')), 300), '')
   where id = p_branch;
  return jsonb_build_object('id', p_branch, 'name', v_name);
end $$;

-- -----------------------------------------------------------------------------
-- Deactivate / reactivate
-- -----------------------------------------------------------------------------
create or replace function public.set_branch_active(p_branch uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  perform app.assert_branch_manager(b.tenant_id);
  if p_active is null then
    raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if b.active = p_active then
    return jsonb_build_object('id', p_branch, 'active', p_active);
  end if;
  if p_active then
    perform app.assert_branch_room(b.tenant_id);
  end if;
  -- Deactivation rules live in the branches_guard_deactivate trigger.
  update public.branches set active = p_active where id = p_branch;
  return jsonb_build_object('id', p_branch, 'active', p_active);
end $$;

revoke execute on function public.branch_admin_overview, public.create_branch, public.update_branch,
  public.set_branch_active from public, anon;
grant execute on function public.branch_admin_overview, public.create_branch, public.update_branch,
  public.set_branch_active to authenticated;
