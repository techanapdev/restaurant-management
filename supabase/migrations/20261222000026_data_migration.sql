-- Data migration from a shop's previous POS (tools/migrator).
--
-- The Go migrator never writes real tables. It logs in as the `migrator` role
-- (no BYPASSRLS, nothing on `public`), COPYs rows into `migration.stg_*`, and
-- calls `migration.apply_run`, which moves one entity at a time into the shop's
-- tables. The shop is always the run's tenant: staging rows carry no tenant,
-- and ids are derived from (tenant, source system, entity, source key), so a
-- re-run or a final delta run updates the same rows instead of duplicating.
--
-- A run is opened by a setup-team member with an active support grant (the
-- owner's 30-day consent) and approved by the owner; members need a separate
-- owner approval (PDPA). Dry runs need no approval and never commit.
--
-- The `migrator` role is created without a password. Set one only where the
-- worker runs (a server secret), never in this repository.

create schema migration;
revoke all on schema migration from public;
comment on schema migration is 'Staging and control tables for importing shop data from another POS. Not exposed over the API.';

do $$ begin
  if not exists (select from pg_roles where rolname = 'migrator') then
    create role migrator nologin noinherit;
  end if;
end $$;
grant usage on schema migration to migrator;
-- Admins (and the pgTAP suite) may act as the worker; they don't inherit its rights.
grant migrator to postgres with inherit false, set true;

-- -----------------------------------------------------------------------------
-- Runs: one import job for one tenant, with per-entity progress.
-- -----------------------------------------------------------------------------
create table migration.runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source_system text not null check (source_system in ('template-v1', 'loyverse')),
  file_hash text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  created_by uuid not null references auth.users (id),
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  members_approved_by uuid references auth.users (id),
  members_approved_at timestamptz,
  -- entity -> {"status": "staged" | "applied", "rows": n, "result": {...}}
  entities jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on migration.runs (tenant_id, created_at desc);
create index on migration.runs (created_by);
create index on migration.runs (approved_by) where approved_by is not null;
create index on migration.runs (members_approved_by) where members_approved_by is not null;

-- What each imported row was when we last wrote it: a re-run updates a row only
-- if nobody has edited it in the app since (its current hash still matches).
create table migration.source_refs (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source_system text not null,
  entity text not null,
  source_key text not null,
  target_id uuid not null,
  import_hash text not null,
  run_id uuid not null references migration.runs (id) on delete cascade,
  primary key (tenant_id, source_system, entity, source_key)
);
create index on migration.source_refs (run_id);

-- -----------------------------------------------------------------------------
-- Staging, in the canonical format. Money is satang (bigint), like the TS side.
-- No tenant_id on purpose: the tenant comes from the run only. The *_id columns
-- are filled by apply_run (ids derived from the run's tenant), so its joins are
-- plain id lookups; the worker's COPY leaves them null.
-- -----------------------------------------------------------------------------
create table migration.stg_categories (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, name text not null, sort int not null default 0,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid,
  primary key (run_id, source_key));
create table migration.stg_modifier_groups (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, name text not null,
  min_select int not null default 0, max_select int not null default 1, sort int not null default 0,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid,
  primary key (run_id, source_key));
create table migration.stg_modifier_options (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, group_key text not null, name text not null,
  price_delta bigint not null default 0, sort int not null default 0,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid, group_id uuid,
  primary key (run_id, source_key));
create table migration.stg_items (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, category_key text, name text not null, description text, sku text,
  price bigint not null, available boolean not null default true, sort int not null default 0,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid, category_id uuid,
  primary key (run_id, source_key));
create table migration.stg_item_prices (
  run_id uuid not null references migration.runs (id) on delete cascade,
  item_key text not null, branch_code text not null, price bigint, available boolean,
  -- resolved by apply_run inside the run's tenant
  item_id uuid, branch_id uuid,
  primary key (run_id, item_key, branch_code));
create table migration.stg_item_modifiers (
  run_id uuid not null references migration.runs (id) on delete cascade,
  item_key text not null, group_key text not null, sort int not null default 0,
  -- resolved by apply_run inside the run's tenant
  item_id uuid, group_id uuid,
  primary key (run_id, item_key, group_key));
create table migration.stg_tables (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, branch_code text not null, label text not null, zone text,
  seats int not null default 4,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid, branch_id uuid,
  primary key (run_id, source_key));
create table migration.stg_members (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, name text, phone text not null, points int not null default 0,
  consent_at timestamptz,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid,
  primary key (run_id, source_key));
create table migration.stg_sales (
  run_id uuid not null references migration.runs (id) on delete cascade,
  source_key text not null, branch_code text not null, bill_no text not null, sold_at timestamptz not null,
  subtotal bigint not null, discount bigint not null default 0, service_charge bigint not null default 0,
  vat bigint not null default 0, total bigint not null, payment_method text not null, status text not null,
  src_file text, src_row int,
  -- resolved by apply_run inside the run's tenant
  target_id uuid, branch_id uuid,
  primary key (run_id, source_key));
create table migration.stg_sale_lines (
  run_id uuid not null references migration.runs (id) on delete cascade,
  sale_key text not null, line_no int not null, item_key text, name text not null,
  qty numeric(10, 3) not null, unit_price bigint not null, amount bigint not null,
  -- resolved by apply_run inside the run's tenant
  sale_id uuid, item_id uuid,
  primary key (run_id, sale_key, line_no));

-- Only the migrator (and apply_run, as owner) reaches staging rows, by grants.
-- No RLS here: Postgres refuses COPY FROM into a table with RLS for a role it
-- applies to, and a policy for the single migrator role would allow every row
-- anyway. App roles have no privilege on this schema's tables at all.
do $$
declare t text;
begin
  foreach t in array array['stg_categories', 'stg_modifier_groups', 'stg_modifier_options', 'stg_items',
    'stg_item_prices', 'stg_item_modifiers', 'stg_tables', 'stg_members', 'stg_sales', 'stg_sale_lines'] loop
    execute format('grant select, insert, delete on migration.%I to migrator', t);
  end loop;
end $$;
alter table migration.runs enable row level security;
create policy migrator_read on migration.runs for select to migrator using (true);
grant select on migration.runs to migrator;
alter table migration.source_refs enable row level security;

revoke all on all tables in schema migration from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Imported data in the shop's own tables.
-- -----------------------------------------------------------------------------
alter table public.customers
  add column imported_from text check (length(imported_from) <= 40),
  add column marketing_consent_at timestamptz;
comment on column public.customers.imported_from is
  'Source POS when the member was imported from the shop''s previous system (who-holds-what for PDPA requests).';
comment on column public.customers.marketing_consent_at is
  'When the member agreed to marketing; null means no consent. Imports set it only from dated evidence in the source file.';

-- Sales history from the previous POS: read-only reporting, no stock or points.
create table public.legacy_sales (
  id uuid primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  branch_id uuid not null,
  source_system text not null,
  bill_no text not null,
  sold_at timestamptz not null,
  subtotal numeric(12, 2) not null,
  discount numeric(12, 2) not null default 0,
  service_charge numeric(12, 2) not null default 0,
  vat numeric(12, 2) not null default 0,
  total numeric(12, 2) not null,
  payment_method text not null check (payment_method in ('cash', 'promptpay', 'card', 'transfer', 'other')),
  status text not null check (status in ('paid', 'refunded')),
  run_id uuid not null,
  created_at timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.legacy_sales (tenant_id, sold_at);
create index on public.legacy_sales (branch_id, sold_at);

create table public.legacy_sale_lines (
  sale_id uuid not null,
  line_no int not null,
  tenant_id uuid not null,
  branch_id uuid not null,
  menu_item_id uuid,
  name text not null,
  qty numeric(10, 3) not null,
  unit_price numeric(12, 2) not null,
  amount numeric(12, 2) not null,
  primary key (sale_id, line_no),
  foreign key (sale_id, tenant_id) references public.legacy_sales (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete set null (menu_item_id)
);
create index on public.legacy_sale_lines (tenant_id);
create index on public.legacy_sale_lines (branch_id);
create index on public.legacy_sale_lines (menu_item_id) where menu_item_id is not null;

alter table public.legacy_sales enable row level security;
alter table public.legacy_sale_lines enable row level security;
create policy read on public.legacy_sales for select to authenticated
  using (branch_id in (select app.my_branch_ids('report.read')));
create policy read on public.legacy_sale_lines for select to authenticated
  using (branch_id in (select app.my_branch_ids('report.read')));
revoke all on public.legacy_sales, public.legacy_sale_lines from anon, authenticated;
grant select on public.legacy_sales, public.legacy_sale_lines to authenticated;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create function migration.ref_id(p_tenant uuid, p_system text, p_entity text, p_key text) returns uuid
language sql immutable set search_path = '' as $$
  select extensions.uuid_generate_v5('6f1c2a7e-3b0d-4c6e-9a51-1d2b8e4f7a90'::uuid,
    p_tenant::text || '/' || p_system || '/' || p_entity || '/' || p_key)
$$;

-- The setup-team grant the run's creator is working under, if still active.
create function migration.active_grant(p_tenant uuid, p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select sg.id from public.support_grants sg
   where sg.tenant_id = p_tenant and sg.user_id = p_user
     and sg.revoked_at is null and sg.starts_at <= now() and sg.expires_at > now()
   order by sg.expires_at desc limit 1
$$;

-- -----------------------------------------------------------------------------
-- App-facing: open and approve runs (called by people, not by the worker).
-- -----------------------------------------------------------------------------
create function public.create_migration_run(p_tenant uuid, p_source text, p_file_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if migration.active_grant(p_tenant, (select auth.uid())) is null then
    raise exception 'setup access to this shop has expired or was not given' using errcode = '42501';
  end if;
  insert into migration.runs (tenant_id, source_system, file_hash, created_by)
  values (p_tenant, p_source, p_file_hash, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- The owner approves the import, and separately the members in it.
create function public.approve_migration_run(p_run uuid, p_members boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare r migration.runs;
begin
  select * into r from migration.runs where id = p_run for update;
  if r.id is null or not exists (
    select 1 from public.tenants t where t.id = r.tenant_id and t.owner_user_id = (select auth.uid())) then
    raise exception 'only the shop owner can approve an import' using errcode = '42501';
  end if;
  update migration.runs set
    approved_by = (select auth.uid()), approved_at = now(),
    members_approved_by = case when p_members then (select auth.uid()) else members_approved_by end,
    members_approved_at = case when p_members then now() else members_approved_at end,
    updated_at = now()
  where id = p_run;
end $$;

revoke all on function public.create_migration_run(uuid, text, text) from public, anon;
revoke all on function public.approve_migration_run(uuid, boolean) from public, anon;
grant execute on function public.create_migration_run(uuid, text, text) to authenticated;
grant execute on function public.approve_migration_run(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Worker-facing: mark an entity as fully staged.
-- -----------------------------------------------------------------------------
create function migration.mark_staged(p_run uuid, p_entity text, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update migration.runs
     set entities = entities || jsonb_build_object(p_entity, jsonb_build_object('status', 'staged', 'rows', p_rows)),
         updated_at = now()
   where id = p_run and status = 'open'
     and coalesce(entities -> p_entity ->> 'status', '') <> 'applied';
  if not found then
    raise exception 'run % is not open, or % is already applied', p_run, p_entity;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- upsert (internal): write one staging table into one shop table, keeping edits.
--
-- A row is inserted when new, updated when the file changed it and nobody has
-- edited it in the app since our last import (its current hash still equals
-- the one in source_refs), and otherwise left alone and counted as kept.
-- Expressions use alias t for the shop row and x for the staging row; $1 is the
-- run, $2 the tenant. Returns {created, updated, unchanged, kept}.
-- -----------------------------------------------------------------------------
create function migration.upsert(
  p_run uuid, p_tenant uuid, p_sys text, p_entity text, p_stg text, p_target text,
  p_cur text, p_new text, p_set text, p_cols text, p_vals text, p_ok text default 'true'
) returns int[]
language plpgsql security definer set search_path = '' as $$
declare v_created int; v_updated int; v_unchanged int; v_kept int;
begin
  execute format($q$
    select count(*) filter (where %3$s = %4$s)::int,
           count(*) filter (where %3$s <> %4$s and %3$s is distinct from ref.import_hash)::int
      from migration.%1$I x
      join public.%2$I t on t.id = x.target_id
      left join migration.source_refs ref
        on ref.tenant_id = $2 and ref.source_system = $3 and ref.entity = $4 and ref.source_key = x.source_key
     where x.run_id = $1 $q$, p_stg, p_target, p_cur, p_new)
    into v_unchanged, v_kept using p_run, p_tenant, p_sys, p_entity;

  execute format($q$
    update public.%2$I t set %5$s
      from migration.%1$I x
      join migration.source_refs ref
        on ref.tenant_id = $2 and ref.source_system = $3 and ref.entity = $4 and ref.source_key = x.source_key
     where x.run_id = $1 and t.id = x.target_id and t.tenant_id = $2
       and %3$s = ref.import_hash and ref.import_hash <> %4$s and (%6$s) $q$,
    p_stg, p_target, p_cur, p_new, p_set, p_ok)
    using p_run, p_tenant, p_sys, p_entity;
  get diagnostics v_updated = row_count;

  execute format($q$
    insert into public.%2$I (id, tenant_id, %3$s)
    select x.target_id, $2, %4$s from migration.%1$I x
     where x.run_id = $1 and (%5$s)
    on conflict (id) do nothing $q$, p_stg, p_target, p_cols, p_vals, p_ok)
    using p_run, p_tenant;
  get diagnostics v_created = row_count;

  -- Remember what we wrote, where the shop row now holds the file's values.
  execute format($q$
    insert into migration.source_refs (tenant_id, source_system, entity, source_key, target_id, import_hash, run_id)
    select $2, $3, $4, x.source_key, t.id, %3$s, $1
      from migration.%1$I x join public.%2$I t on t.id = x.target_id
     where x.run_id = $1 and %3$s = %4$s
    on conflict (tenant_id, source_system, entity, source_key)
      do update set import_hash = excluded.import_hash, run_id = excluded.run_id $q$,
    p_stg, p_target, p_cur, p_new)
    using p_run, p_tenant, p_sys, p_entity;
  return array[v_created, v_updated, v_unchanged, v_kept];
end $$;

-- -----------------------------------------------------------------------------
-- apply_entity (internal): move one staged entity into the tenant. Callers have
-- already checked the run. First it resolves every id once (derived from the
-- run's tenant, or looked up inside it), then writes with plain id joins.
-- Never put migration.ref_id() in a join or a correlated lookup: with stale
-- statistics Postgres re-evaluates it per row pair, which exhausted memory on
-- 100k sale lines in the simulation.
--
-- Result: {"entity", "created", "updated", "unchanged", "kept_edits",
--          "rejected": n, "rejects": [{"key", "reason"}] (first 200)}
-- -----------------------------------------------------------------------------
create function migration.apply_entity(p_run uuid, p_tenant uuid, p_sys text, p_actor uuid, p_entity text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c int[] := array[0, 0, 0, 0];
  c2 int[];
  n int := 0;
  v_count int;
  v_rejects jsonb := '[]';
begin
  if p_entity = 'categories' then
    update migration.stg_categories x set target_id = migration.ref_id(p_tenant, p_sys, 'category', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_categories;
    c := migration.upsert(p_run, p_tenant, p_sys, 'category', 'stg_categories', 'menu_categories',
      'md5(jsonb_build_array(t.name, t.sort)::text)', 'md5(jsonb_build_array(x.name, x.sort)::text)',
      'name = x.name, sort = x.sort', 'name, sort', 'x.name, x.sort');

  elsif p_entity = 'modifiers' then
    update migration.stg_modifier_groups x set target_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_modifier_groups;
    c := migration.upsert(p_run, p_tenant, p_sys, 'modifier_group', 'stg_modifier_groups', 'modifier_groups',
      'md5(jsonb_build_array(t.name, t.min_select, t.max_select, t.sort)::text)',
      'md5(jsonb_build_array(x.name, x.min_select, x.max_select, x.sort)::text)',
      'name = x.name, min_select = x.min_select, max_select = x.max_select, sort = x.sort',
      'name, min_select, max_select, sort', 'x.name, x.min_select, x.max_select, x.sort');

    update migration.stg_modifier_options x
       set target_id = migration.ref_id(p_tenant, p_sys, 'modifier_option', x.source_key),
           group_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.group_key)
     where x.run_id = p_run;
    update migration.stg_modifier_options x set group_id = null
     where x.run_id = p_run and not exists (
       select 1 from public.modifier_groups g where g.id = x.group_id and g.tenant_id = p_tenant);
    analyze migration.stg_modifier_options;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'ไม่พบกลุ่มตัวเลือก ' || x.group_key)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_modifier_options x where x.run_id = p_run and x.group_id is null;
    c2 := migration.upsert(p_run, p_tenant, p_sys, 'modifier_option', 'stg_modifier_options', 'modifier_options',
      'md5(jsonb_build_array(t.name, round(t.price_delta, 2), t.sort)::text)',
      'md5(jsonb_build_array(x.name, round(x.price_delta / 100.0, 2), x.sort)::text)',
      'name = x.name, price_delta = round(x.price_delta / 100.0, 2), sort = x.sort',
      'group_id, name, price_delta, sort', 'x.group_id, x.name, round(x.price_delta / 100.0, 2), x.sort',
      'x.group_id is not null');
    c := array[c[1] + c2[1], c[2] + c2[2], c[3] + c2[3], c[4] + c2[4]];

  elsif p_entity = 'items' then
    update migration.stg_items x
       set target_id = migration.ref_id(p_tenant, p_sys, 'item', x.source_key),
           category_id = case when x.category_key is not null then migration.ref_id(p_tenant, p_sys, 'category', x.category_key) end
     where x.run_id = p_run;
    update migration.stg_items x set category_id = null
     where x.run_id = p_run and x.category_id is not null and not exists (
       select 1 from public.menu_categories k where k.id = x.category_id and k.tenant_id = p_tenant);
    analyze migration.stg_items;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'ไม่พบหมวด ' || x.category_key)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_items x where x.run_id = p_run and x.category_key is not null and x.category_id is null;
    c := migration.upsert(p_run, p_tenant, p_sys, 'item', 'stg_items', 'menu_items',
      'md5(jsonb_build_array(t.name, t.description, round(t.price, 2), t.category_id, t.active)::text)',
      'md5(jsonb_build_array(x.name, x.description, round(x.price / 100.0, 2), x.category_id, x.available)::text)',
      'name = x.name, description = x.description, price = round(x.price / 100.0, 2), category_id = x.category_id, active = x.available',
      'category_id, name, description, price, active, sort, attributes',
      $v$x.category_id, x.name, x.description, round(x.price / 100.0, 2), x.available, x.sort,
         case when x.sku is null then '{}'::jsonb else jsonb_build_object('sku', x.sku) end$v$,
      '(x.category_key is null or x.category_id is not null)');

    -- Branch prices: the file is the source of truth for imported overrides.
    update migration.stg_item_prices x
       set item_id = migration.ref_id(p_tenant, p_sys, 'item', x.item_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    update migration.stg_item_prices x set item_id = null
     where x.run_id = p_run and not exists (
       select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant);
    select v_rejects || coalesce(jsonb_agg(jsonb_build_object('key', x.item_key, 'reason', 'ไม่พบสาขา ' || x.branch_code)), '[]'),
           n + count(*)
      into v_rejects, n
      from migration.stg_item_prices x where x.run_id = p_run and x.branch_id is null;
    insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price, available)
    select p_tenant, x.branch_id, x.item_id, round(x.price / 100.0, 2), x.available
      from migration.stg_item_prices x
     where x.run_id = p_run and x.branch_id is not null and x.item_id is not null
    on conflict (branch_id, menu_item_id) do update set price = excluded.price, available = excluded.available;

    update migration.stg_item_modifiers x
       set item_id = migration.ref_id(p_tenant, p_sys, 'item', x.item_key),
           group_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.group_key)
     where x.run_id = p_run;
    update migration.stg_item_modifiers x
       set item_id = case when exists (select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant) then x.item_id end,
           group_id = case when exists (select 1 from public.modifier_groups g where g.id = x.group_id and g.tenant_id = p_tenant) then x.group_id end
     where x.run_id = p_run;
    insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id, sort)
    select p_tenant, x.item_id, x.group_id, x.sort
      from migration.stg_item_modifiers x
     where x.run_id = p_run and x.item_id is not null and x.group_id is not null
    on conflict do nothing;

  elsif p_entity = 'tables' then
    update migration.stg_tables x
       set target_id = migration.ref_id(p_tenant, p_sys, 'table', x.source_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    analyze migration.stg_tables;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason',
             case when x.branch_id is null then 'ไม่พบสาขา ' || x.branch_code
                  else 'สาขานี้มีโต๊ะชื่อ ' || x.label || ' อยู่แล้ว' end)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_tables x
     where x.run_id = p_run and (x.branch_id is null or exists (
       select 1 from public.dining_tables d where d.branch_id = x.branch_id and d.label = x.label and d.id <> x.target_id));
    c := migration.upsert(p_run, p_tenant, p_sys, 'table', 'stg_tables', 'dining_tables',
      'md5(jsonb_build_array(t.label, t.zone, t.seats)::text)', 'md5(jsonb_build_array(x.label, x.zone, x.seats)::text)',
      'label = x.label, zone = x.zone, seats = x.seats', 'branch_id, label, zone, seats', 'x.branch_id, x.label, x.zone, x.seats',
      'x.branch_id is not null and not exists (select 1 from public.dining_tables o
         where o.branch_id = x.branch_id and o.label = x.label and o.id <> x.target_id)');

  elsif p_entity = 'members' then
    update migration.stg_members x set target_id = migration.ref_id(p_tenant, p_sys, 'member', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_members;
    -- A phone already used by another member of this shop (e.g. via LINE) is not merged.
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'เบอร์นี้เป็นสมาชิกในระบบอยู่แล้ว')), '[]'), count(*)
      into v_rejects, n
      from migration.stg_members x
     where x.run_id = p_run and exists (
       select 1 from public.customers o where o.tenant_id = p_tenant and o.phone = x.phone and o.id <> x.target_id);

    -- Points follow the latest file (final delta run); every change goes through the ledger.
    insert into public.points_ledger (tenant_id, customer_id, delta, kind, note, created_by)
    select p_tenant, k.id, x.points - k.points, 'adjust', 'ยอดแต้มจากระบบเดิม', p_actor
      from migration.stg_members x join public.customers k on k.id = x.target_id and k.tenant_id = p_tenant
     where x.run_id = p_run and x.points <> k.points;
    update public.customers k set points = x.points
      from migration.stg_members x
     where x.run_id = p_run and k.id = x.target_id and k.tenant_id = p_tenant and x.points <> k.points;

    c := migration.upsert(p_run, p_tenant, p_sys, 'member', 'stg_members', 'customers',
      'md5(jsonb_build_array(t.display_name, t.phone)::text)', 'md5(jsonb_build_array(x.name, x.phone)::text)',
      'display_name = x.name, phone = x.phone',
      'display_name, phone, points, imported_from, marketing_consent_at',
      format('x.name, x.phone, x.points, %L, x.consent_at', p_sys),
      'not exists (select 1 from public.customers o where o.tenant_id = $2 and o.phone = x.phone and o.id <> x.target_id)');

    insert into public.points_ledger (tenant_id, customer_id, delta, kind, note, created_by)
    select p_tenant, k.id, k.points, 'adjust', 'ยอดแต้มยกมาจากระบบเดิม', p_actor
      from migration.stg_members x join public.customers k on k.id = x.target_id and k.tenant_id = p_tenant
     where x.run_id = p_run and k.points > 0
       and not exists (select 1 from public.points_ledger l where l.customer_id = k.id);

  else -- sales: history only, never changed once imported
    update migration.stg_sales x
       set target_id = migration.ref_id(p_tenant, p_sys, 'sale', x.source_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    analyze migration.stg_sales;
    select coalesce(jsonb_agg(jsonb_build_object('key', q.source_key, 'reason', 'ไม่พบสาขา ' || q.branch_code)), '[]')
      into v_rejects
      from (select x.source_key, x.branch_code from migration.stg_sales x
             where x.run_id = p_run and x.branch_id is null limit 200) q;
    select count(*) into n from migration.stg_sales x where x.run_id = p_run and x.branch_id is null;

    insert into public.legacy_sales (id, tenant_id, branch_id, source_system, bill_no, sold_at, subtotal, discount,
                                     service_charge, vat, total, payment_method, status, run_id)
    select x.target_id, p_tenant, x.branch_id, p_sys, x.bill_no, x.sold_at,
           round(x.subtotal / 100.0, 2), round(x.discount / 100.0, 2), round(x.service_charge / 100.0, 2),
           round(x.vat / 100.0, 2), round(x.total / 100.0, 2), x.payment_method, x.status, p_run
      from migration.stg_sales x
     where x.run_id = p_run and x.branch_id is not null
    on conflict (id) do nothing;
    get diagnostics v_count = row_count;
    c[1] := v_count;
    select count(*)::int - v_count - n into v_count from migration.stg_sales x where x.run_id = p_run;
    c[3] := v_count;

    update migration.stg_sale_lines x
       set sale_id = migration.ref_id(p_tenant, p_sys, 'sale', x.sale_key),
           item_id = case when x.item_key is not null then migration.ref_id(p_tenant, p_sys, 'item', x.item_key) end
     where x.run_id = p_run;
    update migration.stg_sale_lines x set item_id = null
     where x.run_id = p_run and x.item_id is not null and not exists (
       select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant);
    analyze migration.stg_sale_lines;
    insert into public.legacy_sale_lines (sale_id, line_no, tenant_id, branch_id, menu_item_id, name, qty, unit_price, amount)
    select s.id, x.line_no, p_tenant, s.branch_id, x.item_id, x.name, x.qty,
           round(x.unit_price / 100.0, 2), round(x.amount / 100.0, 2)
      from migration.stg_sale_lines x
      join public.legacy_sales s on s.id = x.sale_id and s.tenant_id = p_tenant
     where x.run_id = p_run
    on conflict (sale_id, line_no) do nothing;
  end if;

  return jsonb_build_object(
    'entity', p_entity, 'created', c[1], 'updated', c[2], 'unchanged', c[3], 'kept_edits', c[4],
    'rejected', coalesce(n, 0),
    'rejects', (select coalesce(jsonb_agg(e), '[]') from (select e from jsonb_array_elements(v_rejects) e limit 200) q));
end $$;

-- -----------------------------------------------------------------------------
-- apply_run: the worker's only way to write.
--
--   apply_run(run, entity)        apply one staged entity for real. Each call is
--                                 its own transaction; an applied entity is
--                                 skipped, so a crashed run resumes where it
--                                 stopped. Needs the owner's approval (and a
--                                 separate one for members).
--   apply_run(run, 'all', true)   dry run: apply every staged entity in order
--                                 (so items see the categories before them),
--                                 report, then roll it all back. A dry run can
--                                 never commit, whoever calls it.
--
-- Both need the run creator's setup access to be active. The tenant is the
-- run's, never a parameter or a staging value.
-- -----------------------------------------------------------------------------
create function migration.apply_run(p_run uuid, p_entity text, p_dry_run boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r migration.runs;
  v_grant uuid;
  v_result jsonb := '{}';
  v_one jsonb;
  e text;
  c_order constant text[] := array['categories', 'modifiers', 'items', 'tables', 'members', 'sales'];
begin
  if p_dry_run and p_entity <> 'all' then
    raise exception 'a dry run covers every staged entity: call apply_run(run, ''all'', true)';
  end if;
  if not p_dry_run and not (p_entity = any (c_order)) then
    raise exception 'unknown entity %', p_entity;
  end if;
  select * into r from migration.runs where id = p_run for update;
  if r.id is null then raise exception 'run % not found', p_run; end if;
  if r.status <> 'open' then raise exception 'run % is %', p_run, r.status; end if;

  v_grant := migration.active_grant(r.tenant_id, r.created_by);
  if v_grant is null then
    raise exception 'setup access for this run has expired; ask the owner to renew it' using errcode = '42501';
  end if;

  if p_dry_run then
    begin
      foreach e in array c_order loop
        if r.entities -> e ->> 'status' in ('staged', 'applied') then
          v_result := v_result || jsonb_build_object(e,
            migration.apply_entity(p_run, r.tenant_id, r.source_system, r.created_by, e));
        end if;
      end loop;
      raise exception using errcode = 'P0D01', message = 'dry run';
    exception when sqlstate 'P0D01' then
      null;  -- everything above is rolled back; v_result survives
    end;
    return v_result || jsonb_build_object('dry_run', true);
  end if;

  if r.approved_at is null then
    raise exception 'the owner has not approved this import' using errcode = '42501';
  end if;
  if p_entity = 'members' and r.members_approved_at is null then
    raise exception 'the owner has not approved importing members' using errcode = '42501';
  end if;
  if r.entities -> p_entity ->> 'status' = 'applied' then
    return (r.entities -> p_entity -> 'result') || jsonb_build_object('skipped', true);
  end if;
  if coalesce(r.entities -> p_entity ->> 'status', '') <> 'staged' then
    raise exception '% is not staged for run %', p_entity, p_run;
  end if;

  v_one := migration.apply_entity(p_run, r.tenant_id, r.source_system, r.created_by, p_entity);

  update migration.runs
     set entities = entities || jsonb_build_object(p_entity,
           jsonb_build_object('status', 'applied', 'rows', entities -> p_entity -> 'rows', 'result', v_one, 'applied_at', now())),
         updated_at = now()
   where id = p_run;

  insert into public.audit_log (tenant_id, actor_user_id, via_grant_id, channel, action, table_name, row_id, new_data)
  values (r.tenant_id, r.created_by, v_grant, 'migration', 'import', p_entity, p_run::text, v_one - 'rejects');

  return v_one;
end $$;

-- Close a run once the shop has opened on us (no more deltas).
create function migration.finish_run(p_run uuid) returns void
language sql security definer set search_path = '' as $$
  update migration.runs set status = 'done', updated_at = now() where id = p_run and status = 'open'
$$;

revoke all on function migration.apply_entity(uuid, uuid, text, uuid, text) from public;
revoke all on function migration.upsert(uuid, uuid, text, text, text, text, text, text, text, text, text, text) from public;
revoke all on function migration.finish_run(uuid) from public;
revoke all on function migration.apply_run(uuid, text, boolean) from public;
revoke all on function migration.mark_staged(uuid, text, int) from public;
revoke all on function migration.ref_id(uuid, text, text, text) from public;
revoke all on function migration.active_grant(uuid, uuid) from public;
grant execute on function migration.apply_run(uuid, text, boolean) to migrator;
grant execute on function migration.mark_staged(uuid, text, int) to migrator;
grant execute on function migration.finish_run(uuid) to migrator;
