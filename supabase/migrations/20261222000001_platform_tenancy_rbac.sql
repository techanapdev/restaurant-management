-- =============================================================================
-- Platform layer: tenants, branches, RBAC (person + role + scope), transfers,
-- one-shift loans, time-boxed support access, audit log. All tenant data is
-- protected by RLS. This layer is shared with future verticals (e.g. salon).
--
-- Conventions
--   * Every tenant-owned table has tenant_id and an RLS policy.
--   * Helper functions live in schema `app` (not exposed through the API).
--   * Policies use set-returning helpers inside (select ...) so Postgres
--     evaluates them once per statement, not once per row.
--   * Statements run inside SECURITY DEFINER functions execute as `postgres`;
--     triggers that enforce caller limits check current_user to tell a direct
--     client write (authenticated) from a trusted server-side function.
-- =============================================================================

create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

create extension if not exists citext with schema extensions;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.tenant_status    as enum ('trial', 'active', 'suspended', 'closed');
create type public.tenant_manager   as enum ('platform', 'partner');
create type public.platform_role    as enum ('admin', 'sales', 'setup');
create type public.role_scope       as enum ('tenant', 'branch');
create type public.assignment_kind  as enum ('permanent', 'loan');
create type public.transfer_status  as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.business_type    as enum ('cafe', 'made_to_order', 'shabu', 'other');

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Which client made the request (pos, web, mcp, liff ...). Sent by the app as
-- the `x-client-channel` header; recorded in the audit log.
create or replace function app.request_channel() returns text
language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-channel'
$$;

-- True when the current statement comes straight from an API client rather
-- than from inside a trusted SECURITY DEFINER function.
create or replace function app.is_client_write() returns boolean
language sql stable as $$
  select current_user in ('authenticated', 'anon')
$$;

-- -----------------------------------------------------------------------------
-- People
-- -----------------------------------------------------------------------------
create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  phone        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();

create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- Our own staff (platform admin, sales, setup).
create table public.platform_staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       public.platform_role not null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Reseller partners. Members see only tenants their partner currently manages.
create table public.partners (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  commission_rate numeric(5, 4) not null default 0 check (commission_rate between 0 and 1),
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table public.partner_members (
  partner_id uuid not null references public.partners (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (partner_id, user_id)
);
create index on public.partner_members (user_id);

-- -----------------------------------------------------------------------------
-- Plans, tenants, branches
-- -----------------------------------------------------------------------------
create table public.plans (
  key           text primary key,
  name          text not null,
  branch_quota  int  not null check (branch_quota > 0),
  monthly_price numeric(12, 2),
  yearly_price  numeric(12, 2),
  features      jsonb not null default '{}'
);

-- 1 tenant = 1 owner = 1 brand. Brand-level master data (menu, ingredients,
-- loyalty) hangs off the tenant; branches override where allowed.
create table public.tenants (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  slug                  text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  owner_user_id         uuid references auth.users (id),
  business_type         public.business_type not null default 'other',
  plan_key              text not null references public.plans (key),
  branch_quota_override int check (branch_quota_override > 0),
  status                public.tenant_status not null default 'trial',
  -- Who sold it (kept for commission even after hand-over) and who manages it.
  sold_by_partner_id    uuid references public.partners (id),
  managed_by            public.tenant_manager not null default 'platform',
  -- Brand design tokens (colors, logo, font); branches inherit.
  theme                 jsonb not null default '{}',
  vat_registered        boolean not null default false,
  tax_id                text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint partner_managed_needs_partner
    check (managed_by = 'platform' or sold_by_partner_id is not null)
);
create index on public.tenants (sold_by_partner_id);
create index on public.tenants (owner_user_id);
create trigger tenants_touch before update on public.tenants
  for each row execute function app.touch_updated_at();

create table public.branches (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null,
  code       text not null check (code ~ '^[A-Za-z0-9_-]{1,20}$'),
  timezone   text not null default 'Asia/Bangkok',
  address    text,
  -- Branch-level settings: pay-first vs pay-later per channel, etc.
  settings   jsonb not null default '{}',
  -- Theme overrides on top of tenants.theme.
  theme      jsonb not null default '{}',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code),
  -- Target for composite FKs so child rows can't point at another tenant's branch.
  unique (id, tenant_id)
);
create index on public.branches (tenant_id);
create trigger branches_touch before update on public.branches
  for each row execute function app.touch_updated_at();

create or replace function app.enforce_branch_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_quota int;
  v_count int;
begin
  if not new.active then
    return new;
  end if;
  select coalesce(t.branch_quota_override, p.branch_quota) into v_quota
    from public.tenants t join public.plans p on p.key = t.plan_key
   where t.id = new.tenant_id;
  select count(*) into v_count
    from public.branches b
   where b.tenant_id = new.tenant_id and b.active and b.id <> new.id;
  if v_count >= v_quota then
    raise exception 'branch quota reached (% of %)', v_count, v_quota
      using errcode = 'P0001', hint = 'upgrade the plan to add branches';
  end if;
  return new;
end $$;
create trigger branches_quota before insert or update of active on public.branches
  for each row execute function app.enforce_branch_quota();

-- -----------------------------------------------------------------------------
-- RBAC catalogue
-- -----------------------------------------------------------------------------
create table public.permissions (
  key         text primary key,
  description text not null
);

-- System roles. `scope` says where a role may be assigned; `rank` prevents
-- privilege escalation (you can only grant roles ranked below your own);
-- `single_branch` pins frontline staff to one branch at a time.
create table public.roles (
  key           text primary key,
  name          text not null,
  scope         public.role_scope not null,
  rank          int  not null check (rank between 1 and 100),
  single_branch boolean not null default false,
  check (scope = 'branch' or not single_branch)
);

create table public.role_permissions (
  role_key       text not null references public.roles (key) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_key, permission_key)
);

-- -----------------------------------------------------------------------------
-- Assignments: person + role + scope (whole brand when branch_id is null).
-- Never deleted: ending sets ends_at, so history is kept for transfers.
-- -----------------------------------------------------------------------------
create table public.role_assignments (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  role_key            text not null references public.roles (key),
  branch_id           uuid,
  kind                public.assignment_kind not null default 'permanent',
  starts_at           timestamptz not null default now(),
  ends_at             timestamptz,
  ended_reason        text,
  transfer_request_id uuid,
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id),
  check (ends_at is null or ends_at >= starts_at),
  -- A loan is always to a branch and always ends (end of shift).
  check (kind = 'permanent' or (branch_id is not null and ends_at is not null))
);
create index on public.role_assignments (user_id, tenant_id) where ends_at is null;
create index on public.role_assignments (tenant_id, branch_id);

-- Staff transfers between branches: source manager requests, someone who
-- covers both branches approves. Single-branch tenants simply re-assign.
create table public.staff_transfer_requests (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  role_key       text not null references public.roles (key),
  from_branch_id uuid not null,
  to_branch_id   uuid not null,
  status         public.transfer_status not null default 'pending',
  note           text,
  requested_by   uuid not null default auth.uid() references auth.users (id),
  requested_at   timestamptz not null default now(),
  decided_by     uuid references auth.users (id),
  decided_at     timestamptz,
  foreign key (from_branch_id, tenant_id) references public.branches (id, tenant_id),
  foreign key (to_branch_id, tenant_id)   references public.branches (id, tenant_id),
  check (from_branch_id <> to_branch_id)
);
create index on public.staff_transfer_requests (tenant_id, status);

alter table public.role_assignments
  add foreign key (transfer_request_id) references public.staff_transfer_requests (id);

-- Time-boxed access for our sales/setup team or a partner's staff to act in a
-- tenant. Every write while a grant is in use is logged with the grant id.
create table public.support_grants (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role_key   text not null references public.roles (key),
  reason     text not null,
  granted_by uuid references auth.users (id),
  starts_at  timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  check (expires_at > starts_at and expires_at <= starts_at + interval '30 days')
);
create index on public.support_grants (user_id) where revoked_at is null;
create index on public.support_grants (tenant_id);

create table public.tenant_invitations (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  email       extensions.citext not null,
  role_key    text not null references public.roles (key),
  branch_id   uuid,
  token       uuid not null unique default gen_random_uuid(),
  invited_by  uuid references auth.users (id),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id)
);
create index on public.tenant_invitations (tenant_id);
create index on public.tenant_invitations (email) where accepted_at is null;

create table public.audit_log (
  id            bigint generated always as identity primary key,
  tenant_id     uuid,
  actor_user_id uuid,
  -- Set when the actor was acting under a support grant ("on whose behalf").
  via_grant_id  uuid references public.support_grants (id),
  channel       text,
  action        text not null,
  table_name    text not null,
  row_id        text,
  old_data      jsonb,
  new_data      jsonb,
  at            timestamptz not null default now()
);
create index on public.audit_log (tenant_id, at desc);
create index on public.audit_log (actor_user_id, at desc);

-- -----------------------------------------------------------------------------
-- Access resolution
-- -----------------------------------------------------------------------------
create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_staff
     where user_id = (select auth.uid()) and active and role = 'admin'
  )
$$;

create or replace function app.is_platform_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_staff where user_id = (select auth.uid()) and active
  )
$$;

create or replace function app.my_partner_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select pm.partner_id
    from public.partner_members pm join public.partners p on p.id = pm.partner_id
   where pm.user_id = (select auth.uid()) and p.active
$$;

-- Every scope the current user holds right now: direct assignments plus
-- support grants (which act brand-wide with the granted role).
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
$$;

-- Tenants where the user holds `perm` in any scope (use for reading brand data).
create or replace function app.my_tenant_ids(perm text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct s.tenant_id
    from app.active_scopes() s
    join public.role_permissions rp on rp.role_key = s.role_key and rp.permission_key = perm
$$;

-- Tenants where the user holds `perm` brand-wide (use for writing brand data).
create or replace function app.my_brand_tenant_ids(perm text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct s.tenant_id
    from app.active_scopes() s
    join public.role_permissions rp on rp.role_key = s.role_key and rp.permission_key = perm
   where s.branch_id is null
$$;

-- Branches covered by `perm` (brand-wide scopes expand to every branch).
create or replace function app.my_branch_ids(perm text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct b.id
    from app.active_scopes() s
    join public.role_permissions rp on rp.role_key = s.role_key and rp.permission_key = perm
    join public.branches b on b.tenant_id = s.tenant_id
                          and (s.branch_id is null or s.branch_id = b.id)
$$;

-- Point checks for use inside functions.
create or replace function app.can_at(p_tenant uuid, p_branch uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app.active_scopes() s
      join public.role_permissions rp on rp.role_key = s.role_key and rp.permission_key = perm
     where s.tenant_id = p_tenant
       and (s.branch_id is null or (p_branch is not null and s.branch_id = p_branch))
  )
$$;

-- Highest role rank the user holds over a scope (brand-wide when p_branch is null).
create or replace function app.my_rank_at(p_tenant uuid, p_branch uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(r.rank), 0)
    from app.active_scopes() s join public.roles r on r.key = s.role_key
   where s.tenant_id = p_tenant
     and (s.branch_id is null or (p_branch is not null and s.branch_id = p_branch))
$$;

-- Grant id to stamp on audit rows: set when the user is acting in a tenant
-- under a support grant rather than a role of their own there.
create or replace function app.support_grant_in_use(p_tenant uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.via_grant_id from app.active_scopes() s
   where s.tenant_id = p_tenant and s.via_grant_id is not null
     and not exists (
       select 1 from app.active_scopes() d where d.tenant_id = p_tenant and d.via_grant_id is null
     )
   limit 1
$$;

-- Users the caller may see profiles of: themselves and staff in branches where
-- the caller has staff.read.
create or replace function app.visible_user_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select (select auth.uid())
  union
  select ra.user_id from public.role_assignments ra
   where ra.branch_id in (select app.my_branch_ids('staff.read'))
      or (ra.branch_id is null and ra.tenant_id in (select app.my_brand_tenant_ids('staff.read')))
$$;

-- -----------------------------------------------------------------------------
-- Assignment rules (trigger is SECURITY INVOKER on purpose: see header)
-- -----------------------------------------------------------------------------
create or replace function app.check_role_assignment() returns trigger
language plpgsql set search_path = '' as $$
declare
  r public.roles;
begin
  select * into r from public.roles where key = new.role_key;

  -- Caller limits first, so callers learn nothing about scopes they can't manage.
  if app.is_client_write() then
    if app.my_rank_at(new.tenant_id, new.branch_id) <= r.rank then
      raise exception 'you can only assign or change roles ranked below your own'
        using errcode = '42501';
    end if;
    if tg_op = 'INSERT' and new.kind = 'loan' then
      raise exception 'use public.loan_staff() for one-shift loans' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.ends_at is not null and old.ends_at <= now() then
      raise exception 'ended assignments are history and cannot be changed' using errcode = '42501';
    end if;
  end if;

  if r.scope = 'tenant' and new.branch_id is not null then
    raise exception 'role % is brand-wide; branch_id must be null', new.role_key;
  elsif r.scope = 'branch' and new.branch_id is null then
    raise exception 'role % must be assigned to a branch', new.role_key;
  end if;

  if tg_op = 'INSERT' and r.single_branch and new.kind = 'permanent' and exists (
    select 1 from public.role_assignments ra join public.roles r2 on r2.key = ra.role_key
     where ra.user_id = new.user_id and ra.tenant_id = new.tenant_id and ra.id <> new.id
       and ra.kind = 'permanent' and r2.single_branch
       and ra.branch_id <> new.branch_id
       and (ra.ends_at is null or ra.ends_at > now())
  ) then
    raise exception 'staff with role % work at one branch; use a transfer instead', new.role_key;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  return new;
end $$;
create trigger role_assignments_check before insert or update on public.role_assignments
  for each row execute function app.check_role_assignment();

-- Keep the owner assignment in step with tenants.owner_user_id.
create or replace function app.sync_tenant_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_user_id is null
     or (tg_op = 'UPDATE' and new.owner_user_id is not distinct from old.owner_user_id) then
    return new;
  end if;
  update public.role_assignments
     set ends_at = now(), ended_reason = 'owner_changed'
   where tenant_id = new.id and role_key = 'owner' and ends_at is null
     and user_id <> new.owner_user_id;
  if not exists (
    select 1 from public.role_assignments
     where tenant_id = new.id and role_key = 'owner' and user_id = new.owner_user_id and ends_at is null
  ) then
    insert into public.role_assignments (tenant_id, user_id, role_key)
    values (new.id, new.owner_user_id, 'owner');
  end if;
  return new;
end $$;
create trigger tenants_sync_owner after insert or update of owner_user_id on public.tenants
  for each row execute function app.sync_tenant_owner();

-- -----------------------------------------------------------------------------
-- Audit
-- -----------------------------------------------------------------------------
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row    jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_tenant uuid  := case when tg_table_name = 'tenants' then (v_row ->> 'id')::uuid
                         else (v_row ->> 'tenant_id')::uuid end;
begin
  insert into public.audit_log
    (tenant_id, actor_user_id, via_grant_id, channel, action, table_name, row_id, old_data, new_data)
  values
    (v_tenant, auth.uid(), app.support_grant_in_use(v_tenant), app.request_channel(),
     lower(tg_op), tg_table_name, v_row ->> 'id',
     case when tg_op <> 'INSERT' then to_jsonb(old) end,
     case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

create trigger audit after insert or update or delete on public.tenants
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.branches
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.role_assignments
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.staff_transfer_requests
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.support_grants
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.tenant_invitations
  for each row execute function app.audit();

-- -----------------------------------------------------------------------------
-- Row level security
-- -----------------------------------------------------------------------------
alter table public.profiles                enable row level security;
alter table public.platform_staff          enable row level security;
alter table public.partners                enable row level security;
alter table public.partner_members         enable row level security;
alter table public.plans                   enable row level security;
alter table public.tenants                 enable row level security;
alter table public.branches                enable row level security;
alter table public.permissions             enable row level security;
alter table public.roles                   enable row level security;
alter table public.role_permissions        enable row level security;
alter table public.role_assignments        enable row level security;
alter table public.staff_transfer_requests enable row level security;
alter table public.support_grants          enable row level security;
alter table public.tenant_invitations      enable row level security;
alter table public.audit_log               enable row level security;

-- Anonymous visitors (QR menu, LIFF before login) get nothing directly; they go
-- through purpose-built functions.
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;

-- Catalogues: readable by any signed-in user.
create policy "read catalogue" on public.plans            for select to authenticated using (true);
create policy "read catalogue" on public.permissions      for select to authenticated using (true);
create policy "read catalogue" on public.roles            for select to authenticated using (true);
create policy "read catalogue" on public.role_permissions for select to authenticated using (true);

-- Profiles
create policy "see own and staff profiles" on public.profiles for select to authenticated
  using (user_id in (select app.visible_user_ids()) or (select app.is_platform_staff()));
create policy "edit own profile" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Platform staff & partners
create policy "see self or admin" on public.platform_staff for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_platform_admin()));
create policy "admin manages" on public.platform_staff for all to authenticated
  using ((select app.is_platform_admin())) with check ((select app.is_platform_admin()));

create policy "members and staff read" on public.partners for select to authenticated
  using (id in (select app.my_partner_ids()) or (select app.is_platform_staff()));
create policy "admin manages" on public.partners for all to authenticated
  using ((select app.is_platform_admin())) with check ((select app.is_platform_admin()));

create policy "members and staff read" on public.partner_members for select to authenticated
  using (partner_id in (select app.my_partner_ids()) or (select app.is_platform_staff()));
create policy "admin manages" on public.partner_members for all to authenticated
  using ((select app.is_platform_admin())) with check ((select app.is_platform_admin()));

-- Tenants: members, the managing partner, platform admin. Created only via
-- public.create_tenant(); owners may edit a few columns only.
create policy "read tenant" on public.tenants for select to authenticated
  using (
    id in (select app.my_tenant_ids('tenant.read'))
    or (managed_by = 'partner' and sold_by_partner_id in (select app.my_partner_ids()))
    or (select app.is_platform_staff())
  );
create policy "owner edits tenant" on public.tenants for update to authenticated
  using (id in (select app.my_brand_tenant_ids('tenant.update')))
  with check (id in (select app.my_brand_tenant_ids('tenant.update')));
create policy "admin edits tenant" on public.tenants for update to authenticated
  using ((select app.is_platform_admin())) with check ((select app.is_platform_admin()));
revoke update on public.tenants from authenticated;
grant update (name, theme, business_type, vat_registered, tax_id) on public.tenants to authenticated;

-- Branches: every member of a tenant can see its branch list (needed for
-- transfers, loans, reports); managing them is brand-level.
create policy "read branches" on public.branches for select to authenticated
  using (
    tenant_id in (select app.my_tenant_ids('branch.read'))
    or (select app.is_platform_staff())
  );
create policy "manage branches" on public.branches for insert to authenticated
  with check (tenant_id in (select app.my_brand_tenant_ids('branch.manage')));
create policy "update branches" on public.branches for update to authenticated
  using (
    tenant_id in (select app.my_brand_tenant_ids('branch.manage'))
    or id in (select app.my_branch_ids('branch.settings'))
  )
  with check (
    tenant_id in (select app.my_brand_tenant_ids('branch.manage'))
    or id in (select app.my_branch_ids('branch.settings'))
  );

-- Role assignments: see your own and those in scopes you manage. Never deleted.
create policy "read assignments" on public.role_assignments for select to authenticated
  using (
    user_id = (select auth.uid())
    or branch_id in (select app.my_branch_ids('staff.read'))
    or (branch_id is null and tenant_id in (select app.my_brand_tenant_ids('staff.read')))
    or (select app.is_platform_admin())
  );
create policy "assign staff" on public.role_assignments for insert to authenticated
  with check (
    branch_id in (select app.my_branch_ids('staff.manage'))
    or (branch_id is null and tenant_id in (select app.my_brand_tenant_ids('staff.manage')))
  );
create policy "end assignments" on public.role_assignments for update to authenticated
  using (
    branch_id in (select app.my_branch_ids('staff.manage'))
    or (branch_id is null and tenant_id in (select app.my_brand_tenant_ids('staff.manage')))
  )
  with check (
    branch_id in (select app.my_branch_ids('staff.manage'))
    or (branch_id is null and tenant_id in (select app.my_brand_tenant_ids('staff.manage')))
  );
revoke update, delete on public.role_assignments from authenticated;
grant update (ends_at, ended_reason) on public.role_assignments to authenticated;

-- Transfer requests: created by the source branch; approved via function.
create policy "read transfers" on public.staff_transfer_requests for select to authenticated
  using (
    user_id = (select auth.uid())
    or from_branch_id in (select app.my_branch_ids('staff.read'))
    or to_branch_id   in (select app.my_branch_ids('staff.read'))
  );
create policy "request transfer" on public.staff_transfer_requests for insert to authenticated
  with check (
    from_branch_id in (select app.my_branch_ids('staff.transfer.request'))
    and status = 'pending' and requested_by = (select auth.uid())
  );
revoke update, delete on public.staff_transfer_requests from authenticated;

-- Support grants: visible to the grantee, the tenant's owner, platform admin.
-- Created/revoked via functions only.
create policy "read grants" on public.support_grants for select to authenticated
  using (
    user_id = (select auth.uid())
    or tenant_id in (select app.my_brand_tenant_ids('support.grant'))
    or (select app.is_platform_admin())
  );
revoke insert, update, delete on public.support_grants from authenticated;

-- Invitations
create policy "read invitations" on public.tenant_invitations for select to authenticated
  using (
    branch_id in (select app.my_branch_ids('staff.manage'))
    or tenant_id in (select app.my_brand_tenant_ids('staff.manage'))
    or (select app.is_platform_admin())
  );
create policy "invite staff" on public.tenant_invitations for insert to authenticated
  with check (
    (branch_id in (select app.my_branch_ids('staff.manage'))
     or (branch_id is null and tenant_id in (select app.my_brand_tenant_ids('staff.manage'))))
    and app.my_rank_at(tenant_id, branch_id) > (select r.rank from public.roles r where r.key = role_key)
  );
create policy "cancel invitations" on public.tenant_invitations for delete to authenticated
  using (
    accepted_at is null and (
      branch_id in (select app.my_branch_ids('staff.manage'))
      or tenant_id in (select app.my_brand_tenant_ids('staff.manage'))
    )
  );
revoke update on public.tenant_invitations from authenticated;

-- Audit log: read-only, owners and platform admin.
create policy "read audit" on public.audit_log for select to authenticated
  using (
    tenant_id in (select app.my_brand_tenant_ids('audit.read'))
    or (select app.is_platform_admin())
  );
revoke insert, update, delete on public.audit_log from authenticated;

-- -----------------------------------------------------------------------------
-- API functions (RPC)
-- -----------------------------------------------------------------------------

-- Platform admin or a partner creates a tenant, its first branch, and an owner
-- invitation. Returns the tenant id.
create or replace function public.create_tenant(
  p_name text, p_slug text, p_plan_key text, p_owner_email text,
  p_business_type public.business_type default 'other',
  p_first_branch_name text default 'สาขาหลัก',
  p_partner_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  if not app.is_platform_admin()
     and (p_partner_id is null or p_partner_id not in (select app.my_partner_ids())) then
    raise exception 'only platform admins or partner members can create tenants' using errcode = '42501';
  end if;

  insert into public.tenants (name, slug, plan_key, business_type, sold_by_partner_id, managed_by)
  values (p_name, p_slug, p_plan_key, p_business_type, p_partner_id,
          case when p_partner_id is null then 'platform' else 'partner' end::public.tenant_manager)
  returning id into v_tenant;

  insert into public.branches (tenant_id, name, code) values (v_tenant, p_first_branch_name, 'MAIN');

  insert into public.tenant_invitations (tenant_id, email, role_key, invited_by)
  values (v_tenant, p_owner_email, 'owner', auth.uid());

  return v_tenant;
end $$;

-- Hand a partner-managed tenant over to us; the partner loses access.
create or replace function public.take_over_tenant(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'platform admin only' using errcode = '42501';
  end if;
  update public.tenants set managed_by = 'platform' where id = p_tenant;
  update public.support_grants g set revoked_at = now(), revoked_by = auth.uid()
   where g.tenant_id = p_tenant and g.revoked_at is null
     and g.user_id in (select pm.user_id from public.partner_members pm);
end $$;

-- Accept an invitation addressed to the signed-in user's email.
create or replace function public.accept_invitation(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  inv   public.tenant_invitations;
  v_uid uuid := auth.uid();
begin
  select * into inv from public.tenant_invitations
   where token = p_token and accepted_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'invitation not found or expired';
  end if;
  if inv.email <> (select u.email from auth.users u where u.id = v_uid)::extensions.citext then
    raise exception 'this invitation is for a different email' using errcode = '42501';
  end if;

  if inv.role_key = 'owner' then
    update public.tenants set owner_user_id = v_uid where id = inv.tenant_id; -- trigger assigns role
  else
    insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, created_by)
    values (inv.tenant_id, v_uid, inv.role_key, inv.branch_id, inv.invited_by);
  end if;

  update public.tenant_invitations set accepted_at = now(), accepted_by = v_uid where id = inv.id;
  return inv.tenant_id;
end $$;

-- Approve or reject a transfer. The approver must cover both branches.
create or replace function public.decide_transfer(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.staff_transfer_requests;
begin
  select * into req from public.staff_transfer_requests where id = p_request and status = 'pending' for update;
  if not found then
    raise exception 'transfer request not found or already decided';
  end if;
  if not (app.can_at(req.tenant_id, req.from_branch_id, 'staff.transfer.approve')
          and app.can_at(req.tenant_id, req.to_branch_id, 'staff.transfer.approve')) then
    raise exception 'approver must cover both branches' using errcode = '42501';
  end if;

  update public.staff_transfer_requests
     set status = case when p_approve then 'approved' else 'rejected' end::public.transfer_status,
         decided_by = auth.uid(), decided_at = now()
   where id = req.id;

  if p_approve then
    update public.role_assignments
       set ends_at = now(), ended_reason = 'transfer', transfer_request_id = req.id
     where tenant_id = req.tenant_id and user_id = req.user_id
       and branch_id = req.from_branch_id and kind = 'permanent'
       and (ends_at is null or ends_at > now());
    insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, transfer_request_id)
    values (req.tenant_id, req.user_id, req.role_key, req.to_branch_id, req.id);
  end if;
end $$;

-- Borrow a staff member from another branch of the same tenant for one shift.
-- The destination manager does this alone; access ends with the shift.
create or replace function public.loan_staff(
  p_user uuid, p_to_branch uuid, p_role_key text, p_ends_at timestamptz
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_id     uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_to_branch;
  if not app.can_at(v_tenant, p_to_branch, 'staff.loan') then
    raise exception 'not allowed to borrow staff into this branch' using errcode = '42501';
  end if;
  if app.my_rank_at(v_tenant, p_to_branch) <= (select rank from public.roles where key = p_role_key) then
    raise exception 'you can only lend roles ranked below your own' using errcode = '42501';
  end if;
  if p_ends_at <= now() or p_ends_at > now() + interval '16 hours' then
    raise exception 'a loan lasts one shift (ends within 16 hours)';
  end if;
  if not exists (
    select 1 from public.role_assignments
     where tenant_id = v_tenant and user_id = p_user and kind = 'permanent'
       and (ends_at is null or ends_at > now())
  ) then
    raise exception 'can only borrow staff who already work for this tenant';
  end if;

  insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, kind, ends_at)
  values (v_tenant, p_user, p_role_key, p_to_branch, 'loan', p_ends_at)
  returning id into v_id;
  return v_id;
end $$;

-- Give our sales/setup staff or a partner member time-boxed access.
create or replace function public.grant_support_access(
  p_tenant uuid, p_user uuid, p_role_key text, p_expires_at timestamptz, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t    public.tenants;
  v_id uuid;
begin
  select * into t from public.tenants where id = p_tenant;
  if not (app.is_platform_admin()
          or p_tenant in (select app.my_brand_tenant_ids('support.grant'))
          or (t.managed_by = 'partner' and t.sold_by_partner_id in (select app.my_partner_ids())
              and p_user = auth.uid())) then
    raise exception 'not allowed to grant support access to this tenant' using errcode = '42501';
  end if;
  if p_role_key = 'owner' then
    raise exception 'support access cannot act as owner';
  end if;
  if not (exists (select 1 from public.platform_staff where user_id = p_user and active)
          or (t.managed_by = 'partner' and exists (
                select 1 from public.partner_members
                 where user_id = p_user and partner_id = t.sold_by_partner_id))) then
    raise exception 'support access is only for platform staff or the managing partner';
  end if;

  insert into public.support_grants (tenant_id, user_id, role_key, reason, granted_by, expires_at)
  values (p_tenant, p_user, p_role_key, p_reason, auth.uid(), p_expires_at)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.revoke_support_access(p_grant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.support_grants;
begin
  select * into g from public.support_grants where id = p_grant;
  if not (app.is_platform_admin() or g.user_id = auth.uid()
          or g.tenant_id in (select app.my_brand_tenant_ids('support.grant'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.support_grants set revoked_at = now(), revoked_by = auth.uid()
   where id = p_grant and revoked_at is null;
end $$;

-- What the signed-in user can access: drives the app's tenant/branch switcher
-- and dashboard routing.
create or replace function public.my_access()
returns table (tenant_id uuid, tenant_name text, branch_id uuid, branch_name text,
               role_key text, via_grant_id uuid, permissions text[])
language sql stable security definer set search_path = '' as $$
  select s.tenant_id, t.name, s.branch_id, b.name, s.role_key, s.via_grant_id,
         array(select rp.permission_key from public.role_permissions rp where rp.role_key = s.role_key order by 1)
    from app.active_scopes() s
    join public.tenants t on t.id = s.tenant_id
    left join public.branches b on b.id = s.branch_id
   order by t.name, b.name nulls first
$$;

revoke execute on function public.create_tenant, public.take_over_tenant, public.accept_invitation,
  public.decide_transfer, public.loan_staff, public.grant_support_access,
  public.revoke_support_access, public.my_access from public, anon;
grant execute on function public.create_tenant, public.take_over_tenant, public.accept_invitation,
  public.decide_transfer, public.loan_staff, public.grant_support_access,
  public.revoke_support_access, public.my_access to authenticated;
