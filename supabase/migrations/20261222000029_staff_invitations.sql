-- Staff who sign in with email: invite, list, revoke, change role, remove.
--
-- Until now the only invitation was the owner's, made when the shop is created.
-- Owners and managers (staff.manage) now invite managers, cashiers and others by
-- email. The invitee opens the link and accepts with public.accept_invitation()
-- (unchanged), which adds the role.
--
-- Rules, checked here (not only in the app):
--   * staff.manage over the scope: brand-wide for brand-wide roles, the branch
--     for branch roles. A branch or area manager works only in the branches they
--     manage and never grants a brand-wide role.
--   * Only roles ranked below the caller's own rank there. The owner role is never
--     given here: ownership changes through the setup flow, one owner per shop.
--   * A shop always keeps an owner.
--   * PIN staff (no email) stay on the branch's PIN page (public.remove_pin_staff).
-- Every change is written to audit_log by the existing triggers on
-- tenant_invitations and role_assignments. No email is sent: the caller copies
-- the link.

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- The caller may give `p_role_key` at `p_branch` (null = brand-wide) in this shop.
-- Returns the role; raises with a message for the user otherwise.
create or replace function app.assert_can_grant(p_tenant uuid, p_role_key text, p_branch uuid)
returns public.roles
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.roles;
begin
  select * into r from public.roles where key = p_role_key;
  if not found then
    raise exception 'ไม่พบตำแหน่งนี้';
  end if;
  if r.key = 'owner' then
    raise exception 'ให้ตำแหน่งเจ้าของร้านจากหน้านี้ไม่ได้' using errcode = 'PT403';
  end if;

  if r.scope = 'tenant' then
    if p_branch is not null then
      raise exception 'ตำแหน่งนี้ดูแลทั้งร้าน ไม่ต้องเลือกสาขา';
    end if;
    if not app.can_at(p_tenant, null, 'staff.manage') then
      raise exception 'ตำแหน่งที่ดูแลทั้งร้าน ให้ได้เฉพาะเจ้าของหรือผู้จัดการแบรนด์' using errcode = 'PT403';
    end if;
  else
    if p_branch is null then
      raise exception 'เลือกสาขาก่อน';
    end if;
    if not exists (select 1 from public.branches b where b.id = p_branch and b.tenant_id = p_tenant and b.active) then
      raise exception 'ไม่พบสาขานี้' using errcode = 'PT404';
    end if;
    if not app.can_at(p_tenant, p_branch, 'staff.manage') then
      raise exception 'คุณไม่ได้ดูแลพนักงานของสาขานี้' using errcode = 'PT403';
    end if;
  end if;

  if app.my_rank_at(p_tenant, p_branch) <= r.rank then
    raise exception 'ให้ได้เฉพาะตำแหน่งที่ต่ำกว่าของคุณ' using errcode = 'PT403';
  end if;
  return r;
end $$;

-- Lock an active email-login assignment the caller may change or end.
create or replace function app.managed_assignment_for_update(p_assignment uuid)
returns public.role_assignments
language plpgsql security definer set search_path = '' as $$
declare
  ra public.role_assignments;
begin
  select * into ra from public.role_assignments where id = p_assignment for update;
  if not found or not app.can_at(ra.tenant_id, ra.branch_id, 'staff.manage') then
    raise exception 'ไม่พบพนักงานคนนี้' using errcode = 'PT404';
  end if;
  if ra.ends_at is not null and ra.ends_at <= now() then
    raise exception 'ตำแหน่งนี้สิ้นสุดไปแล้ว' using errcode = 'PT409';
  end if;
  if ra.kind <> 'permanent' then
    raise exception 'พนักงานยืมตัวจะหมดสิทธิ์เองเมื่อจบกะ';
  end if;
  if app.is_pin_account(ra.user_id) then
    raise exception 'พนักงานที่เข้าด้วย PIN จัดการที่หน้าพนักงาน PIN ของสาขา';
  end if;
  -- Before the rank rule, so an owner trying to leave learns why.
  if ra.role_key = 'owner' and not exists (
    select 1 from public.role_assignments o
     where o.tenant_id = ra.tenant_id and o.role_key = 'owner' and o.id <> ra.id
       and o.starts_at <= now() and (o.ends_at is null or o.ends_at > now())
  ) then
    raise exception 'ร้านต้องมีเจ้าของอย่างน้อยหนึ่งคน' using errcode = 'PT403';
  end if;
  if ra.user_id = auth.uid() then
    raise exception 'เปลี่ยนหรือลบตำแหน่งของตัวเองไม่ได้' using errcode = 'PT403';
  end if;
  if app.my_rank_at(ra.tenant_id, ra.branch_id)
     <= (select r.rank from public.roles r where r.key = ra.role_key) then
    raise exception 'จัดการได้เฉพาะคนที่ตำแหน่งต่ำกว่าคุณ' using errcode = 'PT403';
  end if;
  return ra;
end $$;

revoke execute on function app.assert_can_grant(uuid, text, uuid), app.managed_assignment_for_update(uuid)
  from public, anon;

-- -----------------------------------------------------------------------------
-- Invite
-- -----------------------------------------------------------------------------
create or replace function public.invite_staff(
  p_tenant uuid, p_email text, p_role_key text, p_branch uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  r       public.roles;
  inv     public.tenant_invitations;
begin
  r := app.assert_can_grant(p_tenant, p_role_key, p_branch);
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    raise exception 'อีเมลไม่ถูกต้อง';
  end if;
  if v_email like 'pin-%@pin.local' then
    raise exception 'อีเมลนี้ใช้เชิญไม่ได้';
  end if;
  if exists (
    select 1 from public.tenant_invitations i
     where i.tenant_id = p_tenant and i.email = v_email::extensions.citext
       and i.accepted_at is null and i.expires_at > now()
  ) then
    raise exception 'อีเมลนี้มีคำเชิญที่ยังใช้ได้อยู่ ยกเลิกคำเชิญเดิมก่อนถ้าจะเชิญใหม่' using errcode = 'PT409';
  end if;
  if exists (
    select 1 from public.role_assignments ra join auth.users u on u.id = ra.user_id
     where ra.tenant_id = p_tenant and u.email::extensions.citext = v_email::extensions.citext
       and ra.role_key = r.key and ra.branch_id is not distinct from p_branch
       and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
  ) then
    raise exception 'คนนี้มีตำแหน่งนี้อยู่แล้ว' using errcode = 'PT409';
  end if;

  -- Expiry: the table default (7 days), like other staff invitations.
  insert into public.tenant_invitations (tenant_id, email, role_key, branch_id, invited_by)
  values (p_tenant, v_email, r.key, case when r.scope = 'branch' then p_branch end, auth.uid())
  returning * into inv;

  return jsonb_build_object('id', inv.id, 'token', inv.token, 'expiresAt', inv.expires_at);
end $$;

-- -----------------------------------------------------------------------------
-- Revoke a pending invitation (the link stops working).
-- -----------------------------------------------------------------------------
create or replace function public.revoke_staff_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.tenant_invitations;
begin
  select * into inv from public.tenant_invitations where id = p_invitation for update;
  if not found or not app.can_at(inv.tenant_id, inv.branch_id, 'staff.manage') then
    raise exception 'ไม่พบคำเชิญนี้' using errcode = 'PT404';
  end if;
  if inv.accepted_at is not null then
    raise exception 'คำเชิญนี้ถูกรับไปแล้ว' using errcode = 'PT409';
  end if;
  if app.my_rank_at(inv.tenant_id, inv.branch_id)
     <= (select r.rank from public.roles r where r.key = inv.role_key) then
    raise exception 'ยกเลิกได้เฉพาะคำเชิญตำแหน่งที่ต่ำกว่าของคุณ' using errcode = 'PT403';
  end if;
  delete from public.tenant_invitations where id = inv.id;
end $$;

-- -----------------------------------------------------------------------------
-- Change a role (ends the old assignment, starts a new one: history is kept)
-- -----------------------------------------------------------------------------
create or replace function public.change_staff_role(
  p_assignment uuid, p_role_key text, p_branch uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ra   public.role_assignments;
  r    public.roles;
  v_id uuid;
begin
  ra := app.managed_assignment_for_update(p_assignment);
  r := app.assert_can_grant(ra.tenant_id, p_role_key, p_branch);
  if ra.role_key = r.key and ra.branch_id is not distinct from p_branch then
    return ra.id;
  end if;

  update public.role_assignments set ends_at = now(), ended_reason = 'role_changed' where id = ra.id;
  insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, created_by)
  values (ra.tenant_id, ra.user_id, r.key, case when r.scope = 'branch' then p_branch end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Remove a role (the person loses access through it now).
-- -----------------------------------------------------------------------------
create or replace function public.remove_staff_role(p_assignment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ra public.role_assignments;
begin
  ra := app.managed_assignment_for_update(p_assignment);
  update public.role_assignments set ends_at = now(), ended_reason = 'removed' where id = ra.id;
end $$;

-- -----------------------------------------------------------------------------
-- Overview for the staff page: current staff, open/expired invitations, and
-- which roles the caller can give where. Brand-wide managers see the whole
-- shop; branch and area managers see the branches they manage.
-- -----------------------------------------------------------------------------
create or replace function public.staff_overview(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid        uuid := auth.uid();
  v_brand_wide boolean := app.can_at(p_tenant, null, 'staff.manage');
  v_brand_rank int := app.my_rank_at(p_tenant, null);
  v_branches   uuid[];
begin
  select coalesce(array_agg(b.id), '{}') into v_branches
    from public.branches b
   where b.tenant_id = p_tenant and b.id in (select app.my_branch_ids('staff.manage'));
  if not v_brand_wide and cardinality(v_branches) = 0 then
    raise exception 'ไม่มีสิทธิ์ดูแลพนักงานของร้านนี้' using errcode = 'PT403';
  end if;

  return jsonb_build_object(
    'brandWide', v_brand_wide,
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
               'assignmentId', ra.id,
               'userId', ra.user_id,
               'name', coalesce(nullif(p.display_name, ''),
                                case when pin then 'พนักงาน' else split_part(u.email, '@', 1) end),
               'email', case when pin then null else u.email end,
               'pinLogin', pin,
               'roleKey', ra.role_key,
               'roleName', r.name,
               'roleRank', r.rank,
               'branchId', ra.branch_id,
               'branchName', b.name,
               'loan', ra.kind = 'loan',
               'since', ra.starts_at,
               'endsAt', ra.ends_at,
               'isMe', ra.user_id = v_uid,
               'canManage', not pin and ra.kind = 'permanent' and ra.user_id <> v_uid
                            and app.my_rank_at(p_tenant, ra.branch_id) > r.rank)
             order by r.rank desc, b.name nulls first, coalesce(nullif(p.display_name, ''), u.email))
        from public.role_assignments ra
        join public.roles r on r.key = ra.role_key
        join auth.users u on u.id = ra.user_id
        cross join lateral (select u.email like 'pin-%@pin.local' as pin) x
        left join public.profiles p on p.user_id = ra.user_id
        left join public.branches b on b.id = ra.branch_id
       where ra.tenant_id = p_tenant
         and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
         and (v_brand_wide or ra.branch_id = any (v_branches))
    ), '[]'),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id,
               'email', i.email,
               'roleKey', i.role_key,
               'roleName', r.name,
               'branchId', i.branch_id,
               'branchName', b.name,
               'token', i.token,
               'createdAt', i.created_at,
               'expiresAt', i.expires_at,
               'expired', i.expires_at <= now(),
               'invitedByName', coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)))
             order by i.created_at desc)
        from public.tenant_invitations i
        join public.roles r on r.key = i.role_key
        left join public.branches b on b.id = i.branch_id
        left join auth.users u on u.id = i.invited_by
        left join public.profiles p on p.user_id = i.invited_by
       where i.tenant_id = p_tenant and i.accepted_at is null
         and i.expires_at > now() - interval '30 days'
         and (v_brand_wide or i.branch_id = any (v_branches))
         and app.my_rank_at(p_tenant, i.branch_id) > r.rank
    ), '[]'),
    -- Roles the caller can give: brand-wide ones, and per branch.
    'brandRoleKeys', case when v_brand_wide then coalesce((
      select jsonb_agg(r.key order by r.rank desc) from public.roles r
       where r.scope = 'tenant' and r.key <> 'owner' and r.rank < v_brand_rank), '[]') else '[]' end,
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name,
               'roleKeys', coalesce((
                 select jsonb_agg(r.key order by r.rank desc) from public.roles r
                  where r.scope = 'branch' and r.rank < app.my_rank_at(p_tenant, b.id)), '[]'))
             order by b.created_at)
        from public.branches b
       where b.id = any (v_branches) and b.active
    ), '[]'),
    'roles', (select jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'scope', r.scope, 'rank', r.rank)
                               order by r.rank desc) from public.roles r)
  );
end $$;

revoke execute on function public.invite_staff(uuid, text, text, uuid), public.revoke_staff_invitation(uuid),
  public.change_staff_role(uuid, text, uuid), public.remove_staff_role(uuid), public.staff_overview(uuid)
  from public, anon;
grant execute on function public.invite_staff(uuid, text, text, uuid), public.revoke_staff_invitation(uuid),
  public.change_staff_role(uuid, text, uuid), public.remove_staff_role(uuid), public.staff_overview(uuid)
  to authenticated;
