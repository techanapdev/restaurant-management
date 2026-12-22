-- Owner consent for the setup team.
--
-- Our sales/setup staff or a partner's staff create the shop and invite the
-- owner. They get no access to the shop's data until the owner, accepting the
-- invitation, ticks "let the setup team set up my shop": that creates a
-- 30-day support grant for the person who set the shop up. The owner sees,
-- renews (another 30 days) or revokes it on the shop's support-access page.
-- Every change made under a grant is already audit-logged with the grant id.

-- Who gets access when the owner consents, and the consent's evidence trail.
alter table public.tenant_invitations
  add column setup_user_id uuid references auth.users (id);
alter table public.support_grants
  add column invitation_id uuid references public.tenant_invitations (id),
  add column renewed_from uuid references public.support_grants (id);

comment on column public.tenant_invitations.setup_user_id is
  'Setup-team member who gets a 30-day support grant if the owner consents on accepting.';
comment on column public.support_grants.invitation_id is
  'Set when the grant came from the owner''s consent on accepting this invitation.';

-- Length of one consent or renewal.
create or replace function app.setup_access_period() returns interval
language sql immutable as $$ select interval '30 days' $$;

-- Platform staff, or a member of the partner that manages this tenant.
create or replace function app.is_setup_team_for(p_tenant uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_staff s where s.user_id = p_user and s.active)
      or exists (
        select 1 from public.tenants t
          join public.partner_members pm on pm.partner_id = t.sold_by_partner_id
          join public.partners p on p.id = pm.partner_id and p.active
         where t.id = p_tenant and t.managed_by = 'partner' and pm.user_id = p_user)
$$;

-- -----------------------------------------------------------------------------
-- create_tenant: any active platform staff (sales/setup/admin) or a partner
-- member; the creator becomes the setup contact. Returns the invitation token
-- so the creator can send the owner their link.
-- -----------------------------------------------------------------------------
drop function public.create_tenant(text, text, text, text, public.business_type, text, uuid);
create function public.create_tenant(
  p_name text, p_slug text, p_plan_key text, p_owner_email text,
  p_business_type public.business_type default 'other',
  p_first_branch_name text default 'สาขาหลัก',
  p_partner_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_token  uuid;
begin
  if p_partner_id is null and not app.is_platform_staff() then
    raise exception 'เฉพาะทีมงานหรือพาร์ตเนอร์สร้างร้านได้' using errcode = '42501';
  end if;
  if p_partner_id is not null and p_partner_id not in (select app.my_partner_ids()) then
    raise exception 'คุณไม่ได้อยู่ในพาร์ตเนอร์นี้' using errcode = '42501';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'ต้องใส่ชื่อร้าน';
  end if;
  if p_owner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'อีเมลเจ้าของร้านไม่ถูกต้อง';
  end if;

  insert into public.tenants (name, slug, plan_key, business_type, sold_by_partner_id, managed_by)
  values (trim(p_name), p_slug, p_plan_key, p_business_type, p_partner_id,
          case when p_partner_id is null then 'platform' else 'partner' end::public.tenant_manager)
  returning id into v_tenant;

  insert into public.branches (tenant_id, name, code)
  values (v_tenant, coalesce(nullif(trim(p_first_branch_name), ''), 'สาขาหลัก'), 'MAIN');

  insert into public.tenant_invitations (tenant_id, email, role_key, invited_by, setup_user_id, expires_at)
  values (v_tenant, lower(trim(p_owner_email)), 'owner', auth.uid(), auth.uid(), now() + interval '14 days')
  returning token into v_token;

  return jsonb_build_object('tenantId', v_tenant, 'invitationToken', v_token);
end $$;

-- -----------------------------------------------------------------------------
-- Invitation preview: what the link is for, before signing in. The token is an
-- unguessable secret sent to the invitee, so whoever holds it may see this.
-- -----------------------------------------------------------------------------
create or replace function public.invitation_preview(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tenantName', t.name,
    'roleKey', i.role_key,
    'roleName', r.name,
    'branchName', b.name,
    'email', i.email,
    'expiresAt', i.expires_at,
    'status', case when i.accepted_at is not null then 'accepted'
                   when i.expires_at <= now() then 'expired' else 'open' end,
    'setupTeam', case when i.setup_user_id is null then null else jsonb_build_object(
        'name', coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)),
        'organisation', coalesce(pa.name, 'ทีมงานผู้ให้บริการระบบ'),
        'days', extract(day from app.setup_access_period())::int) end)
    from public.tenant_invitations i
    join public.tenants t on t.id = i.tenant_id
    join public.roles r on r.key = i.role_key
    left join public.branches b on b.id = i.branch_id
    left join auth.users u on u.id = i.setup_user_id
    left join public.profiles p on p.user_id = i.setup_user_id
    left join public.partners pa on pa.id = t.sold_by_partner_id and t.managed_by = 'partner'
   where i.token = p_token
$$;

-- -----------------------------------------------------------------------------
-- accept_invitation: as before, plus the owner's consent for the setup team.
-- -----------------------------------------------------------------------------
drop function public.accept_invitation(uuid);
create function public.accept_invitation(p_token uuid, p_setup_consent boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  inv     public.tenant_invitations;
  v_uid   uuid := auth.uid();
  v_grant uuid;
begin
  select * into inv from public.tenant_invitations
   where token = p_token and accepted_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'ไม่พบคำเชิญ หรือคำเชิญหมดอายุแล้ว' using errcode = 'PT404';
  end if;
  if inv.email <> (select u.email from auth.users u where u.id = v_uid)::extensions.citext then
    raise exception 'คำเชิญนี้ส่งถึงอีเมลอื่น เข้าสู่ระบบด้วยอีเมลที่ได้รับคำเชิญ' using errcode = '42501';
  end if;

  if inv.role_key = 'owner' then
    update public.tenants set owner_user_id = v_uid where id = inv.tenant_id; -- trigger assigns role
  else
    insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, created_by)
    values (inv.tenant_id, v_uid, inv.role_key, inv.branch_id, inv.invited_by);
  end if;

  update public.tenant_invitations set accepted_at = now(), accepted_by = v_uid where id = inv.id;

  -- Consent only means something from the owner, for a setup contact who is
  -- still on the setup team.
  if p_setup_consent and inv.role_key = 'owner' and inv.setup_user_id is not null
     and inv.setup_user_id <> v_uid and app.is_setup_team_for(inv.tenant_id, inv.setup_user_id) then
    insert into public.support_grants
      (tenant_id, user_id, role_key, reason, granted_by, expires_at, invitation_id)
    values
      (inv.tenant_id, inv.setup_user_id, 'brand_manager', 'เจ้าของยินยอมให้ตั้งค่าร้านตอนรับคำเชิญ',
       v_uid, now() + app.setup_access_period(), inv.id)
    returning id into v_grant;
  end if;

  return jsonb_build_object('tenantId', inv.tenant_id, 'supportGrantId', v_grant);
end $$;

-- -----------------------------------------------------------------------------
-- grant_support_access: only the owner (support.grant) or a platform admin.
-- Partners can no longer grant themselves access; they get it from the owner.
-- -----------------------------------------------------------------------------
create or replace function public.grant_support_access(
  p_tenant uuid, p_user uuid, p_role_key text, p_expires_at timestamptz, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not (app.is_platform_admin() or p_tenant in (select app.my_brand_tenant_ids('support.grant'))) then
    raise exception 'not allowed to grant support access to this tenant' using errcode = '42501';
  end if;
  if p_role_key = 'owner' then
    raise exception 'support access cannot act as owner';
  end if;
  if not app.is_setup_team_for(p_tenant, p_user) then
    raise exception 'support access is only for platform staff or the managing partner';
  end if;

  insert into public.support_grants (tenant_id, user_id, role_key, reason, granted_by, expires_at)
  values (p_tenant, p_user, p_role_key, p_reason, auth.uid(), p_expires_at)
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Owner renews a grant for another 30 days from now (a new grant row, so the
-- log shows each consent; the old one ends now).
-- -----------------------------------------------------------------------------
create or replace function public.renew_support_access(p_grant uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g    public.support_grants;
  v_id uuid;
begin
  select * into g from public.support_grants where id = p_grant for update;
  if not found or g.tenant_id not in (select app.my_brand_tenant_ids('support.grant')) then
    raise exception 'ไม่พบสิทธิ์นี้' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.support_grants where renewed_from = g.id) then
    raise exception 'สิทธิ์นี้ต่ออายุไปแล้ว' using errcode = 'PT409';
  end if;
  if not app.is_setup_team_for(g.tenant_id, g.user_id) then
    raise exception 'คนนี้ไม่ได้อยู่ในทีมเซตอัปแล้ว';
  end if;

  update public.support_grants set revoked_at = now(), revoked_by = auth.uid()
   where id = g.id and revoked_at is null and expires_at > now();

  insert into public.support_grants
    (tenant_id, user_id, role_key, reason, granted_by, expires_at, invitation_id, renewed_from)
  values
    (g.tenant_id, g.user_id, g.role_key, 'เจ้าของต่ออายุ', auth.uid(),
     now() + app.setup_access_period(), g.invitation_id, g.id)
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- The owner's view: who has had access, until when, and how much they changed.
-- -----------------------------------------------------------------------------
create or replace function public.support_access_list(p_tenant uuid)
returns table (
  id uuid, user_name text, organisation text, role_name text, reason text,
  starts_at timestamptz, expires_at timestamptz, revoked_at timestamptz,
  active boolean, renewable boolean, via_consent boolean, changes bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant not in (select app.my_brand_tenant_ids('support.grant')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select g.id,
         coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)),
         coalesce(pa.name, 'ทีมงานผู้ให้บริการระบบ'),
         r.name, g.reason, g.starts_at, g.expires_at, g.revoked_at,
         g.revoked_at is null and g.starts_at <= now() and g.expires_at > now(),
         not exists (select 1 from public.support_grants n where n.renewed_from = g.id)
           and app.is_setup_team_for(g.tenant_id, g.user_id),
         g.invitation_id is not null,
         (select count(*) from public.audit_log a where a.via_grant_id = g.id)
    from public.support_grants g
    join public.roles r on r.key = g.role_key
    left join auth.users u on u.id = g.user_id
    left join public.profiles p on p.user_id = g.user_id
    left join public.partner_members pm on pm.user_id = g.user_id
    left join public.partners pa on pa.id = pm.partner_id
   where g.tenant_id = p_tenant
   order by (g.revoked_at is null and g.expires_at > now()) desc, g.created_at desc;
end $$;

-- -----------------------------------------------------------------------------
-- The setup team's view: shops I created or can set up now.
-- -----------------------------------------------------------------------------
create or replace function public.my_setup_shops()
returns table (
  tenant_id uuid, tenant_name text, status public.tenant_status, business_type public.business_type,
  owner_email text, invitation_token uuid, invitation_status text, access_until timestamptz
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.status, t.business_type, i.email::text,
         case when i.accepted_at is null then i.token end,
         case when i.accepted_at is not null then 'accepted'
              when i.expires_at <= now() then 'expired' else 'open' end,
         (select max(g.expires_at) from public.support_grants g
           where g.tenant_id = t.id and g.user_id = (select auth.uid())
             and g.revoked_at is null and g.expires_at > now())
    from public.tenant_invitations i
    join public.tenants t on t.id = i.tenant_id
   where i.setup_user_id = (select auth.uid()) and i.role_key = 'owner'
   order by i.created_at desc
$$;

revoke execute on function public.create_tenant, public.accept_invitation, public.grant_support_access,
  public.renew_support_access, public.support_access_list, public.my_setup_shops,
  public.invitation_preview, app.is_setup_team_for from public, anon;
grant execute on function public.create_tenant, public.accept_invitation, public.grant_support_access,
  public.renew_support_access, public.support_access_list, public.my_setup_shops
  to authenticated;
grant execute on function public.invitation_preview to anon, authenticated;
