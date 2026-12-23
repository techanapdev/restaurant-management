-- Partners after day one: who is on a partner's team, setup access granted at any time, and a new
-- link for an owner who lost theirs.
--
--   * Platform admins alone manage partners and their members (there is no lead role in a partner).
--   * Leaving the team, or the partner being suspended, ends every borrowed access at once. The shops
--     themselves are not touched.
--   * Only the owner lets someone in. A setup-team member may ask, and never decides for themselves.
--   * An owner's invitation can be made again until someone has accepted it.

-- -----------------------------------------------------------------------------
-- Borrowed access lives only as long as the borrower is on the shop's setup team
-- -----------------------------------------------------------------------------

-- As before, plus the last line: checked on every request, so a grant given in the same moment as the
-- person was removed opens nothing.
create or replace function app.active_scopes()
returns table (tenant_id uuid, branch_id uuid, role_key text, via_grant_id uuid)
language sql stable security definer set search_path = '' as $$
  select ra.tenant_id, ra.branch_id, ra.role_key, null::uuid
    from public.role_assignments ra
    join public.tenants t on t.id = ra.tenant_id and t.status <> 'closed'
   where ra.user_id = (select auth.uid())
     and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
  union all
  select sg.tenant_id, null::uuid, sg.role_key, sg.id
    from public.support_grants sg
   where sg.user_id = (select auth.uid())
     and sg.revoked_at is null and sg.starts_at <= now() and sg.expires_at > now()
     and app.is_setup_team_for(sg.tenant_id, sg.user_id)
$$;

create table public.support_access_requests (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role_key   text not null references public.roles (key) check (role_key <> 'owner'),
  days       int  not null check (days between 1 and 30),
  reason     text not null check (length(reason) between 1 and 300),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  grant_id   uuid references public.support_grants (id) on delete set null
);
create unique index support_access_requests_one_open on public.support_access_requests (tenant_id, user_id) where status = 'pending';
create index on public.support_access_requests (tenant_id, created_at desc);
create index on public.support_access_requests (user_id);
create index on public.support_access_requests (decided_by) where decided_by is not null;
create index on public.support_access_requests (grant_id) where grant_id is not null;
alter table public.support_access_requests enable row level security;
revoke all on public.support_access_requests from anon, authenticated;
grant select on public.support_access_requests to authenticated;
create policy "asker, owner and admin read" on public.support_access_requests for select to authenticated
  using (user_id = (select auth.uid())
         or tenant_id in (select app.my_brand_tenant_ids('support.grant'))
         or (select app.is_platform_admin()));
create trigger audit after insert or update or delete on public.support_access_requests
  for each row execute function app.audit();

-- End what these people borrowed in this partner's shops, and what they were asking for. Rows are
-- revoked, not just hidden, so coming back to the team does not bring old access back.
create or replace function app.end_partner_access(p_partner uuid, p_users uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.support_grants g set revoked_at = now(), revoked_by = auth.uid()
    from public.tenants t
   where t.id = g.tenant_id and t.sold_by_partner_id = p_partner and t.managed_by = 'partner'
     and g.user_id = any (p_users) and g.revoked_at is null and g.expires_at > now();
  update public.support_access_requests r set status = 'cancelled', decided_at = now()
    from public.tenants t
   where t.id = r.tenant_id and t.sold_by_partner_id = p_partner and t.managed_by = 'partner'
     and r.user_id = any (p_users) and r.status = 'pending';
$$;

-- Triggers, so no way of removing a member or suspending a partner can skip it.
create or replace function app.partner_member_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.end_partner_access(old.partner_id, array[old.user_id]);
  return null;
end $$;
create trigger partner_member_left after delete on public.partner_members
  for each row execute function app.partner_member_left();

create or replace function app.partner_suspended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.end_partner_access(new.id, array(select pm.user_id from public.partner_members pm where pm.partner_id = new.id));
  return null;
end $$;
create trigger partner_suspended after update of active on public.partners
  for each row when (old.active and not new.active) execute function app.partner_suspended();

create trigger audit after insert or update or delete on public.partners for each row execute function app.audit();
create trigger audit after insert or update or delete on public.partner_members for each row execute function app.audit();

-- Partners and members change only through the functions below.
revoke insert, update, delete, truncate on public.partners, public.partner_members from anon, authenticated;

-- Someone working in a shop on borrowed access could otherwise give themselves, or a colleague, a staff
-- role there that outlives it. Staff roles for the setup team come from the shop's own people.
create or replace function app.borrowed_staffing(p_tenant uuid, p_giver uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.role_assignments ra
                       join public.role_permissions rp on rp.role_key = ra.role_key and rp.permission_key = 'staff.manage'
                      where ra.tenant_id = p_tenant and ra.user_id = p_giver
                        and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now()))
     and (app.is_setup_team_for(p_tenant, p_user)
          or exists (select 1 from public.support_grants g where g.tenant_id = p_tenant and g.user_id = p_user))
$$;
create or replace function app.refuse_borrowed_staffing() returns trigger
language plpgsql set search_path = '' as $$
declare
  -- Accepting an invitation: the giver is whoever sent it. A client's own created_by is not believed.
  v_giver uuid := case when not app.is_client_write() and auth.uid() = new.user_id then new.created_by else auth.uid() end;
begin
  if tg_op = 'UPDATE' and new.ends_at is not null and (old.ends_at is null or new.ends_at <= old.ends_at) then
    return new; -- ending a role sooner is always fine
  end if;
  if new.role_key <> 'owner' and v_giver is not null and app.borrowed_staffing(new.tenant_id, v_giver, new.user_id) then
    raise exception 'ทีมเซตอัปรับตำแหน่งในร้านได้จากเจ้าของหรือคนของร้านเท่านั้น' using errcode = 'PT403';
  end if;
  return new;
end $$;
-- Named to run after role_assignments_check, which turns away callers who manage nobody here.
create trigger role_assignments_not_borrowed before insert or update of ends_at on public.role_assignments
  for each row execute function app.refuse_borrowed_staffing();

revoke execute on function app.end_partner_access(uuid, uuid[]), app.partner_member_left(), app.partner_suspended(),
  app.borrowed_staffing(uuid, uuid, uuid), app.refuse_borrowed_staffing() from public, anon, authenticated;
grant execute on function app.borrowed_staffing(uuid, uuid, uuid) to authenticated; -- the trigger runs as the client

-- -----------------------------------------------------------------------------
-- Partners and their members: platform admins only
-- -----------------------------------------------------------------------------
create table public.partner_invitations (
  id          uuid primary key default gen_random_uuid(),
  partner_id  uuid not null references public.partners (id) on delete cascade,
  email       extensions.citext not null,
  token_hash  text not null unique, -- the link itself is shown once and not kept
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null
);
create unique index partner_invitations_one_open on public.partner_invitations (partner_id, email) where accepted_at is null;
create index on public.partner_invitations (invited_by) where invited_by is not null;
create index on public.partner_invitations (accepted_by) where accepted_by is not null;
create index partner_invitations_partner on public.partner_invitations (partner_id);
alter table public.partner_invitations enable row level security;
revoke all on public.partner_invitations from anon, authenticated;
create trigger audit after insert or update or delete on public.partner_invitations
  for each row execute function app.audit();

create or replace function app.assert_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
end $$;

create or replace function app.clean_partner_name(p_name text, p_except uuid default null) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_name text := trim(coalesce(p_name, ''));
begin
  if length(v_name) not between 1 and 120 then
    raise exception 'ใส่ชื่อพาร์ตเนอร์ ยาวไม่เกิน 120 ตัว';
  end if;
  if exists (select 1 from public.partners where lower(name) = lower(v_name) and id is distinct from p_except) then
    raise exception 'มีพาร์ตเนอร์ชื่อนี้แล้ว' using errcode = 'PT409';
  end if;
  return v_name;
end $$;

create or replace function app.clean_invite_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    raise exception 'อีเมลไม่ถูกต้อง';
  end if;
  if v_email like 'pin-%@pin.local' then
    raise exception 'อีเมลนี้ใช้เชิญไม่ได้';
  end if;
  return v_email;
end $$;
revoke execute on function app.assert_platform_admin(), app.clean_partner_name(text, uuid), app.clean_invite_email(text)
  from public, anon, authenticated;

create or replace function public.partner_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'name', p.name, 'active', p.active, 'createdAt', p.created_at,
             'shops', (select count(*) from public.tenants t where t.sold_by_partner_id = p.id),
             'members', (select count(*) from public.partner_members m where m.partner_id = p.id))
           order by p.active desc, p.name)
      from public.partners p), '[]');
end $$;

create or replace function public.partner_detail(p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.partners;
begin
  perform app.assert_platform_admin();
  select * into p from public.partners where id = p_partner;
  if not found then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'id', p.id, 'name', p.name, 'active', p.active, 'createdAt', p.created_at,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'userId', m.user_id, 'name', app.user_label(m.user_id), 'email', u.email, 'since', m.created_at,
               'shopsOpen', (select count(distinct g.tenant_id) from public.support_grants g
                               join public.tenants t on t.id = g.tenant_id and t.sold_by_partner_id = p.id and t.managed_by = 'partner'
                              where g.user_id = m.user_id and g.revoked_at is null and g.starts_at <= now() and g.expires_at > now()))
             order by m.created_at, m.user_id)
        from public.partner_members m join auth.users u on u.id = m.user_id where m.partner_id = p.id), '[]'),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'expiresAt', i.expires_at, 'expired', i.expires_at <= now())
             order by i.created_at desc)
        from public.partner_invitations i where i.partner_id = p.id and i.accepted_at is null), '[]'),
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'slug', t.slug, 'status', t.status, 'managedBy', t.managed_by,
               'hasOwner', t.owner_user_id is not null, 'createdAt', t.created_at,
               'branches', (select count(*) from public.branches b where b.tenant_id = t.id and b.active))
             order by t.created_at desc)
        from public.tenants t where t.sold_by_partner_id = p.id), '[]'));
end $$;

create or replace function public.create_partner(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform app.assert_platform_admin();
  insert into public.partners (name) values (app.clean_partner_name(p_name)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.rename_partner(p_partner uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  update public.partners set name = app.clean_partner_name(p_name, p_partner) where id = p_partner;
  if not found then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
end $$;

-- Suspending ends every member's access to the partner's shops (trigger above) and stops them opening
-- shops, answering requests or accepting invitations. The shops keep running and stay the partner's.
create or replace function public.set_partner_active(p_partner uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  update public.partners set active = p_active where id = p_partner;
  if not found then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
end $$;

-- Adds the account with this email. Without one, says so: only an admin is ever told.
create or replace function public.add_partner_member(p_partner uuid, p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_user  uuid;
begin
  perform app.assert_platform_admin();
  v_email := app.clean_invite_email(p_email);
  perform 1 from public.partners where id = p_partner for share;
  if not found then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = v_email limit 1;
  if v_user is null then
    raise exception 'ยังไม่มีบัญชีที่ใช้อีเมลนี้ สร้างลิงก์เชิญแทน' using errcode = 'PT404';
  end if;
  insert into public.partner_members (partner_id, user_id) values (p_partner, v_user) on conflict do nothing;
  if not found then
    raise exception 'คนนี้อยู่ในทีมแล้ว' using errcode = 'PT409';
  end if;
  delete from public.partner_invitations where partner_id = p_partner and email = v_email::extensions.citext and accepted_at is null;
  return v_user;
end $$;

-- A link for someone to join with this email. The token is returned once; asking again replaces it.
create or replace function public.invite_partner_member(p_partner uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_token uuid := gen_random_uuid();
  v_until timestamptz;
begin
  perform app.assert_platform_admin();
  v_email := app.clean_invite_email(p_email);
  perform 1 from public.partners where id = p_partner for no key update; -- one invitation at a time
  if not found then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.partner_members m join auth.users u on u.id = m.user_id
              where m.partner_id = p_partner and lower(u.email) = v_email) then
    raise exception 'คนนี้อยู่ในทีมแล้ว' using errcode = 'PT409';
  end if;
  delete from public.partner_invitations where partner_id = p_partner and email = v_email::extensions.citext and accepted_at is null;
  insert into public.partner_invitations (partner_id, email, token_hash, invited_by)
  values (p_partner, v_email, encode(extensions.digest(v_token::text, 'sha256'), 'hex'), auth.uid())
  returning expires_at into v_until;
  return jsonb_build_object('token', v_token, 'expiresAt', v_until);
end $$;

create or replace function public.revoke_partner_invitation(p_partner uuid, p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  delete from public.partner_invitations where id = p_invitation and partner_id = p_partner and accepted_at is null;
  if not found then
    raise exception 'ไม่พบคำเชิญนี้' using errcode = 'PT404';
  end if;
end $$;

create or replace function public.remove_partner_member(p_partner uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_platform_admin();
  delete from public.partner_members where partner_id = p_partner and user_id = p_user;
  if not found then
    raise exception 'ไม่พบคนนี้ในทีม' using errcode = 'PT404';
  end if;
  -- No way back in through a link still in their chat.
  delete from public.partner_invitations i using auth.users u
   where i.partner_id = p_partner and i.accepted_at is null and u.id = p_user and i.email = u.email::extensions.citext;
end $$;

-- What the link is for. Whoever holds it sees the invited email, never whether it has an account.
create or replace function public.partner_invitation_preview(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('partnerName', p.name, 'email', i.email, 'expiresAt', i.expires_at,
           'status', case when i.accepted_at is not null then 'accepted'
                          when i.expires_at <= now() or not p.active then 'expired' else 'open' end)
    from public.partner_invitations i join public.partners p on p.id = i.partner_id
   where i.token_hash = encode(extensions.digest(p_token::text, 'sha256'), 'hex')
$$;

create or replace function public.accept_partner_invitation(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  inv   public.partner_invitations;
  v_uid uuid := auth.uid();
begin
  select i.* into inv from public.partner_invitations i
   where i.token_hash = encode(extensions.digest(p_token::text, 'sha256'), 'hex')
     and i.accepted_at is null and i.expires_at > now()
   for update;
  if not found or not exists (select 1 from public.partners p where p.id = inv.partner_id and p.active) then
    raise exception 'ไม่พบคำเชิญ หรือคำเชิญหมดอายุแล้ว' using errcode = 'PT404';
  end if;
  if inv.email is distinct from (select u.email from auth.users u where u.id = v_uid)::extensions.citext then
    raise exception 'คำเชิญนี้ส่งถึงอีเมลอื่น เข้าสู่ระบบด้วยอีเมลที่ได้รับคำเชิญ' using errcode = 'PT403';
  end if;
  insert into public.partner_members (partner_id, user_id) values (inv.partner_id, v_uid) on conflict do nothing;
  update public.partner_invitations set accepted_at = now(), accepted_by = v_uid where id = inv.id;
  return inv.partner_id;
end $$;

-- -----------------------------------------------------------------------------
-- The owner grants setup access at any time
-- -----------------------------------------------------------------------------

-- Every grant after the first consent goes through here: one live access per person and shop, never to
-- oneself, never as owner, only to the shop's setup team, at most 30 days.
create or replace function app.start_support_grant(
  p_tenant uuid, p_user uuid, p_role_key text, p_expires_at timestamptz, p_reason text, p_renewed_from uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_id     uuid;
begin
  if p_user = auth.uid() then
    raise exception 'ให้สิทธิ์ตัวเองไม่ได้' using errcode = 'PT403';
  end if;
  if p_role_key = 'owner' or not exists (select 1 from public.roles where key = p_role_key) then
    raise exception 'support access cannot act as owner';
  end if;
  if not app.is_setup_team_for(p_tenant, p_user) then
    raise exception 'support access is only for platform staff or the managing partner';
  end if;
  if v_reason = '' or length(v_reason) > 300 then
    raise exception 'ใส่เหตุผล ยาวไม่เกิน 300 ตัว';
  end if;
  -- A few minutes over is the app server's clock, not a longer grant.
  if p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + app.setup_access_period() + interval '5 minutes' then
    raise exception 'ให้สิทธิ์ได้ครั้งละ 1 ถึง 30 วัน';
  end if;

  perform 1 from public.tenants where id = p_tenant for no key update; -- two at once: the later one stays
  update public.support_grants set revoked_at = now(), revoked_by = auth.uid()
   where tenant_id = p_tenant and user_id = p_user and revoked_at is null and expires_at > now();
  insert into public.support_grants (tenant_id, user_id, role_key, reason, granted_by, expires_at, invitation_id, renewed_from)
  values (p_tenant, p_user, p_role_key, v_reason, auth.uid(), least(p_expires_at, now() + app.setup_access_period()),
          (select invitation_id from public.support_grants where id = p_renewed_from), p_renewed_from)
  returning id into v_id;
  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  select p_tenant, p_user, 'support.granted', 'เจ้าของร้านให้สิทธิ์ตั้งค่าร้านแล้ว', left(t.name, 80), '/t/' || p_tenant
    from public.tenants t where t.id = p_tenant;
  return v_id;
end $$;
revoke execute on function app.start_support_grant(uuid, uuid, text, timestamptz, text, uuid) from public, anon, authenticated;

-- The owner only. Platform admins could do this before; nobody lets themselves into a shop now.
create or replace function public.grant_support_access(
  p_tenant uuid, p_user uuid, p_role_key text, p_expires_at timestamptz, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('support.grant')) then
    raise exception 'not allowed to grant support access to this tenant' using errcode = '42501';
  end if;
  v_id := app.start_support_grant(p_tenant, p_user, p_role_key, p_expires_at, p_reason);
  update public.support_access_requests
     set status = 'approved', decided_at = now(), decided_by = auth.uid(), grant_id = v_id
   where tenant_id = p_tenant and user_id = p_user and status = 'pending';
  return v_id;
end $$;

-- As before, for as long as the owner picks.
drop function public.renew_support_access(uuid);
create function public.renew_support_access(p_grant uuid, p_days int default 30) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g public.support_grants;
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
  return app.start_support_grant(g.tenant_id, g.user_id, g.role_key, now() + make_interval(days => p_days), 'เจ้าของต่ออายุ', g.id);
end $$;

-- As before; one row per grant even for someone in two partners, the shop's own partner as their
-- organisation, and nothing to renew while the person already has newer access.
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
  select g.id, app.user_label(g.user_id),
         case when pa.name is null or exists (select 1 from public.platform_staff s where s.user_id = g.user_id)
              then 'ทีมงานผู้ให้บริการระบบ' else pa.name end,
         r.name, g.reason, g.starts_at, g.expires_at, g.revoked_at, live.now,
         not exists (select 1 from public.support_grants n where n.renewed_from = g.id)
           and app.is_setup_team_for(g.tenant_id, g.user_id)
           and (live.now or not exists (select 1 from public.support_grants o
                 where o.tenant_id = g.tenant_id and o.user_id = g.user_id and o.created_at >= g.created_at and o.id <> g.id)),
         g.invitation_id is not null,
         (select count(*) from public.audit_log a where a.via_grant_id = g.id)
    from public.support_grants g
    cross join lateral (select g.revoked_at is null and g.starts_at <= now() and g.expires_at > now() as now) live
    join public.roles r on r.key = g.role_key
    join public.tenants t on t.id = g.tenant_id
    left join public.partners pa on pa.id = t.sold_by_partner_id
   where g.tenant_id = p_tenant
   order by live.now desc, g.created_at desc;
end $$;

-- Whom the owner can let in, and who is asking. The partner's team; ours when the shop has no partner,
-- or the partner is suspended or has nobody.
create or replace function public.support_access_options(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_partner uuid;
  v_name    text;
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('support.grant')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select p.id, p.name into v_partner, v_name
    from public.tenants t join public.partners p on p.id = t.sold_by_partner_id and p.active
   where t.id = p_tenant and t.managed_by = 'partner'
     and exists (select 1 from public.partner_members m where m.partner_id = p.id and m.user_id <> auth.uid());
  return jsonb_build_object(
    'organisation', coalesce(v_name, 'ทีมงานผู้ให้บริการระบบ'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('userId', w.user_id, 'name', app.user_label(w.user_id)) order by app.user_label(w.user_id))
        from (select m.user_id from public.partner_members m where m.partner_id = v_partner
              union
              select s.user_id from public.platform_staff s where v_partner is null and s.active) w
       where w.user_id <> auth.uid()), '[]'),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'name', app.user_label(q.user_id), 'roleName', r.name,
                                          'days', q.days, 'reason', q.reason, 'createdAt', q.created_at) order by q.created_at)
        from public.support_access_requests q join public.roles r on r.key = q.role_key
       where q.tenant_id = p_tenant and q.status = 'pending' and app.is_setup_team_for(q.tenant_id, q.user_id)), '[]'));
end $$;

-- A setup-team member asks; nothing opens until the owner says yes.
create or replace function public.ask_support_access(p_tenant uuid, p_role_key text, p_days int, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_id     uuid;
  v_wait   int;
begin
  if p_tenant is null or not app.is_setup_team_for(p_tenant, auth.uid()) then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  if p_role_key is null or p_role_key = 'owner' or not exists (select 1 from public.roles where key = p_role_key) then
    raise exception 'ขอสิทธิ์นี้ไม่ได้';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'ขอสิทธิ์ได้ครั้งละ 1 ถึง 30 วัน';
  end if;
  if v_reason = '' or length(v_reason) > 300 then
    raise exception 'ใส่เหตุผล ยาวไม่เกิน 300 ตัว';
  end if;
  if not exists (select 1 from app.owner_ids(p_tenant)) then
    raise exception 'ร้านนี้ยังไม่มีเจ้าของ ให้เจ้าของรับคำเชิญก่อน';
  end if;
  insert into public.support_access_requests (tenant_id, user_id, role_key, days, reason)
  values (p_tenant, auth.uid(), p_role_key, p_days, v_reason)
  on conflict (tenant_id, user_id) where status = 'pending' do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'ส่งคำขอไปแล้ว รอเจ้าของร้านตอบ' using errcode = 'PT409';
  end if;
  v_wait := public.rate_limit_hit('support_ask', p_tenant || '|' || auth.uid(), 5, 86400);
  if v_wait > 0 then
    raise exception 'ขอบ่อยเกินไป ลองใหม่พรุ่งนี้' using errcode = 'PT429';
  end if;
  perform app.notify_owners(p_tenant, 'support.request', 'ทีมเซตอัปขอสิทธิ์เข้าร้าน',
    left(app.user_label(auth.uid()), 80) || ' ขอ ' || p_days || ' วัน: ' || v_reason, '/t/' || p_tenant || '/support');
  return v_id;
end $$;

-- The owner's answer. They may allow fewer or more days than asked. Returns the access, if given.
create or replace function public.decide_support_request(p_request uuid, p_approve boolean, p_days int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  q       public.support_access_requests;
  v_grant uuid;
begin
  select * into q from public.support_access_requests where id = p_request for update;
  if not found or q.tenant_id not in (select app.my_brand_tenant_ids('support.grant')) then
    raise exception 'ไม่พบคำขอนี้' using errcode = 'PT404';
  end if;
  if q.status <> 'pending' then
    raise exception 'คำขอนี้ตอบไปแล้ว' using errcode = 'PT409';
  end if;
  if p_approve is null then
    raise exception 'เลือกอนุญาตหรือไม่อนุญาต';
  end if;
  if p_approve then
    v_grant := app.start_support_grant(q.tenant_id, q.user_id, q.role_key,
                                       now() + make_interval(days => coalesce(p_days, q.days)), q.reason);
  else
    insert into public.notifications (tenant_id, user_id, kind, title, body, link)
    select q.tenant_id, q.user_id, 'support.declined', 'เจ้าของร้านไม่อนุญาตคำขอสิทธิ์', left(t.name, 80), '/setup'
      from public.tenants t where t.id = q.tenant_id;
  end if;
  update public.support_access_requests
     set status = case when p_approve then 'approved' else 'declined' end,
         decided_at = now(), decided_by = auth.uid(), grant_id = v_grant
   where id = q.id;
  return v_grant;
end $$;

-- -----------------------------------------------------------------------------
-- The owner's invitation, again
-- -----------------------------------------------------------------------------

-- As before, plus: an owner's link works only while the shop has no owner, and not for the people of the
-- partner who sent it (they would be consenting to themselves).
create or replace function public.accept_invitation(p_token uuid, p_setup_consent boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  inv     public.tenant_invitations;
  v_uid   uuid := auth.uid();
  v_owner uuid;
  v_grant uuid;
begin
  select * into inv from public.tenant_invitations
   where token = p_token and accepted_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'ไม่พบคำเชิญ หรือคำเชิญหมดอายุแล้ว' using errcode = 'PT404';
  end if;
  if inv.email is distinct from (select u.email from auth.users u where u.id = v_uid)::extensions.citext then
    raise exception 'คำเชิญนี้ส่งถึงอีเมลอื่น เข้าสู่ระบบด้วยอีเมลที่ได้รับคำเชิญ' using errcode = '42501';
  end if;

  if inv.role_key = 'owner' then
    select owner_user_id into v_owner from public.tenants where id = inv.tenant_id for no key update;
    if v_owner <> v_uid then
      raise exception 'ร้านนี้มีเจ้าของแล้ว' using errcode = 'PT409';
    end if;
    if app.on_partner_team(inv.tenant_id, v_uid) then
      raise exception 'คนในทีมพาร์ตเนอร์เป็นเจ้าของร้านที่ดูแลอยู่ไม่ได้' using errcode = 'PT403';
    end if;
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

create or replace function app.on_partner_team(p_tenant uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenants t join public.partner_members m on m.partner_id = t.sold_by_partner_id
                  where t.id = p_tenant and t.managed_by = 'partner' and m.user_id = p_user)
$$;

-- Platform admins, and the current members of the partner that manages the shop.
create or replace function app.can_reissue_owner_invite(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_platform_admin() or exists (
    select 1 from public.tenants t where t.id = p_tenant and t.managed_by = 'partner'
       and t.sold_by_partner_id in (select app.my_partner_ids()))
$$;
revoke execute on function app.on_partner_team(uuid, uuid), app.can_reissue_owner_invite(uuid) from public, anon, authenticated;

-- A new link for the owner, to the same email or a corrected one. Every earlier link is dead at once.
create or replace function public.reissue_owner_invitation(p_tenant uuid, p_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t       public.tenants;
  inv     public.tenant_invitations;
  v_email text := nullif(trim(coalesce(p_email, '')), '');
  v_setup uuid;
  v_wait  int;
begin
  if p_tenant is null or not app.can_reissue_owner_invite(p_tenant) then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  -- Same order as accept_invitation (invitation, then shop), so the two take turns.
  perform 1 from public.tenant_invitations i where i.tenant_id = p_tenant and i.role_key = 'owner' order by i.id for update;
  select * into t from public.tenants where id = p_tenant for no key update;
  if not found then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  if t.owner_user_id is not null
     or exists (select 1 from public.tenant_invitations i where i.tenant_id = p_tenant and i.role_key = 'owner' and i.accepted_at is not null) then
    raise exception 'ร้านนี้มีเจ้าของแล้ว ออกลิงก์ใหม่ไม่ได้' using errcode = 'PT409';
  end if;
  v_wait := public.rate_limit_hit('owner_invite', p_tenant::text, 5, 3600);
  if v_wait > 0 then
    raise exception 'ออกลิงก์ใหม่บ่อยเกินไป รออีก % นาที', ceil(v_wait / 60.0) using errcode = 'PT429';
  end if;

  select * into inv from public.tenant_invitations i
   where i.tenant_id = p_tenant and i.role_key = 'owner' order by i.created_at desc, i.id limit 1;
  v_email := app.clean_invite_email(coalesce(v_email, inv.email::text));
  if exists (select 1 from auth.users u where lower(u.email) = v_email and app.on_partner_team(p_tenant, u.id)) then
    raise exception 'ใช้อีเมลของคนในทีมพาร์ตเนอร์เป็นเจ้าของร้านไม่ได้';
  end if;
  -- The owner's consent is for a named person: the first contact while still on the team, else whoever
  -- sends this one. An admin helping out with a partner's shop does not become its setup contact.
  v_setup := case when inv.setup_user_id is not null and app.is_setup_team_for(p_tenant, inv.setup_user_id) then inv.setup_user_id
                  when t.managed_by = 'platform' or app.on_partner_team(p_tenant, auth.uid()) then auth.uid() end;

  update public.tenant_invitations set token = gen_random_uuid(), expires_at = least(expires_at, now())
   where tenant_id = p_tenant and role_key = 'owner' and id is distinct from inv.id;
  if inv.id is null then
    insert into public.tenant_invitations (tenant_id, email, role_key, invited_by, setup_user_id)
    values (p_tenant, v_email, 'owner', auth.uid(), v_setup) returning * into inv;
  else
    update public.tenant_invitations
       set token = gen_random_uuid(), email = v_email, invited_by = auth.uid(), setup_user_id = v_setup,
           expires_at = now() + interval '7 days'
     where id = inv.id returning * into inv;
  end if;
  return jsonb_build_object('token', inv.token, 'email', inv.email, 'expiresAt', inv.expires_at);
end $$;

-- The setup team's shops: those I opened, all of my partners', and for admins every shop still without
-- an owner. Someone no longer on the team sees none of them.
drop function public.my_setup_shops();
create function public.my_setup_shops()
returns table (
  tenant_id uuid, tenant_name text, status public.tenant_status, business_type public.business_type,
  owner_email text, invitation_token uuid, invitation_status text, access_until timestamptz,
  invitation_expires_at timestamptz, can_reissue boolean, partner_name text, access_request text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.status, t.business_type, coalesce(i.email::text, ''),
         case when s.state = 'open' then i.token end, s.state,
         (select max(g.expires_at) from public.support_grants g
           where g.tenant_id = t.id and g.user_id = (select auth.uid())
             and g.revoked_at is null and g.expires_at > now() and app.is_setup_team_for(t.id, g.user_id)),
         case when s.state <> 'accepted' then i.expires_at end,
         s.state <> 'accepted' and app.can_reissue_owner_invite(t.id),
         p.name,
         (select q.status from public.support_access_requests q
           where q.tenant_id = t.id and q.user_id = (select auth.uid()) order by q.created_at desc, q.id limit 1)
    from public.tenants t
    left join public.partners p on p.id = t.sold_by_partner_id and t.managed_by = 'partner'
    left join lateral (select * from public.tenant_invitations x
                        where x.tenant_id = t.id and x.role_key = 'owner'
                        order by x.accepted_at is not null desc, x.created_at desc, x.id limit 1) i on true
    cross join lateral (select case when t.owner_user_id is not null or i.accepted_at is not null then 'accepted'
                                    when i.expires_at > now() then 'open' else 'expired' end as state) s
   where (i.setup_user_id = (select auth.uid()) and app.is_setup_team_for(t.id, i.setup_user_id))
      or (t.managed_by = 'partner' and t.sold_by_partner_id in (select app.my_partner_ids()))
      or (t.owner_user_id is null and (select app.is_platform_admin()))
   order by t.created_at desc, t.id
$$;

revoke execute on function public.partner_list(), public.partner_detail(uuid), public.create_partner(text), public.rename_partner(uuid, text),
  public.set_partner_active(uuid, boolean), public.add_partner_member(uuid, text), public.invite_partner_member(uuid, text),
  public.revoke_partner_invitation(uuid, uuid), public.remove_partner_member(uuid, uuid), public.partner_invitation_preview(uuid),
  public.accept_partner_invitation(uuid), public.renew_support_access(uuid, int), public.support_access_options(uuid),
  public.ask_support_access(uuid, text, int, text), public.decide_support_request(uuid, boolean, int),
  public.reissue_owner_invitation(uuid, text), public.my_setup_shops() from public, anon;
grant execute on function public.partner_list(), public.partner_detail(uuid), public.create_partner(text), public.rename_partner(uuid, text),
  public.set_partner_active(uuid, boolean), public.add_partner_member(uuid, text), public.invite_partner_member(uuid, text),
  public.revoke_partner_invitation(uuid, uuid), public.remove_partner_member(uuid, uuid), public.partner_invitation_preview(uuid),
  public.accept_partner_invitation(uuid), public.renew_support_access(uuid, int), public.support_access_options(uuid),
  public.ask_support_access(uuid, text, int, text), public.decide_support_request(uuid, boolean, int),
  public.reissue_owner_invitation(uuid, text), public.my_setup_shops() to authenticated;
grant execute on function public.partner_invitation_preview(uuid) to anon;
