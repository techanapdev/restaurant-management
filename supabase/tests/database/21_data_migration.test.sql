-- pgTAP: importing a shop's data from its previous POS (migration.apply_run).
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;

-- Run one statement as the worker's database role.
create function pg_temp.as_migrator(p_sql text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  set local role migrator;
  execute p_sql into v;
  reset role;
  return v;
end $$;

-- Stage the same small file for a run (what the Go worker COPYs).
create function pg_temp.stage(p_run uuid, p_price bigint default 6000) returns void language plpgsql as $$
begin
  perform pg_temp.as_migrator(format($s$
    with a as (insert into migration.stg_categories (run_id, source_key, name, sort) values (%1$L, 'c-main', 'จานเดียว', 1), (%1$L, 'c-drink', 'เครื่องดื่ม', 2) returning 1),
         b as (insert into migration.stg_modifier_groups (run_id, source_key, name, min_select, max_select) values (%1$L, 'g-spicy', 'ระดับเผ็ด', 1, 1) returning 1),
         c as (insert into migration.stg_modifier_options (run_id, source_key, group_key, name, price_delta, sort) values
                 (%1$L, 'o-mild', 'g-spicy', 'เผ็ดน้อย', 0, 1), (%1$L, 'o-hot', 'g-spicy', 'เผ็ดมาก', 500, 2), (%1$L, 'o-bad', 'g-missing', 'x', 0, 3) returning 1),
         d as (insert into migration.stg_items (run_id, source_key, category_key, name, sku, price) values
                 (%1$L, 'i-kaprao', 'c-main', 'กะเพราหมูสับ', 'K01', %2$s), (%1$L, 'i-tea', 'c-drink', 'ชาเย็น', 'D01', 3500),
                 (%1$L, 'i-orphan', 'c-gone', 'เมนูหลงหมวด', null, 1000) returning 1),
         e as (insert into migration.stg_item_prices (run_id, item_key, branch_code, price, available) values
                 (%1$L, 'i-kaprao', 'A1', 6500, true), (%1$L, 'i-tea', 'ZZ', 4000, true) returning 1),
         f as (insert into migration.stg_item_modifiers (run_id, item_key, group_key) values (%1$L, 'i-kaprao', 'g-spicy') returning 1),
         g as (insert into migration.stg_tables (run_id, source_key, branch_code, label, zone, seats) values
                 (%1$L, 't-1', 'A1', 'T1', 'ในร้าน', 4), (%1$L, 't-x', 'ZZ', 'T9', null, 2) returning 1),
         h as (insert into migration.stg_members (run_id, source_key, name, phone, points) values
                 (%1$L, 'm-1', 'สมหญิง', '+66812345678', 50) returning 1),
         i as (insert into migration.stg_sales (run_id, source_key, branch_code, bill_no, sold_at, subtotal, total, payment_method, status) values
                 (%1$L, 's-1', 'A1', 'R-0001', '2026-10-01 12:00+07', 9500, 9500, 'cash', 'paid') returning 1),
         j as (insert into migration.stg_sale_lines (run_id, sale_key, line_no, item_key, name, qty, unit_price, amount) values
                 (%1$L, 's-1', 1, 'i-kaprao', 'กะเพราหมูสับ', 1, 6000, 6000), (%1$L, 's-1', 2, null, 'เมนูที่เลิกขายแล้ว', 1, 3500, 3500) returning 1)
    select null::jsonb$s$, p_run, p_price));
  perform pg_temp.as_migrator(format('select null::jsonb from (select migration.mark_staged(%L, %L, 1)) x', p_run, e))
    from unnest(array['categories', 'modifiers', 'items', 'tables', 'members', 'sales']) e;
end $$;

create function pg_temp.apply_all(p_run uuid) returns jsonb language plpgsql as $$
declare v jsonb := '{}'; e text;
begin
  foreach e in array array['categories', 'modifiers', 'items', 'tables', 'members', 'sales'] loop
    v := v || jsonb_build_object(e, pg_temp.as_migrator(format('select migration.apply_run(%L, %L)', p_run, e)));
  end loop;
  return v;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@t.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@t.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'setup@t.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'setup-expired@t.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('10000000-0000-0000-0000-0000000000aa', 'A', 'mig-a', 'growth', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-0000000000bb', 'B', 'mig-b', 'growth', '00000000-0000-0000-0000-0000000000b1');
-- Both shops have a branch coded A1: the lookup must stay inside the run's shop.
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-0000000000aa', 'A main', 'A1'),
  ('20000000-0000-0000-0000-0000000000bb', '10000000-0000-0000-0000-0000000000bb', 'B main', 'A1');
insert into public.role_assignments (tenant_id, branch_id, user_id, role_key) values
  ('10000000-0000-0000-0000-0000000000aa', null, '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-0000000000bb', null, '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.support_grants (id, tenant_id, user_id, role_key, reason, granted_by, starts_at, expires_at) values
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000c1',
   'brand_manager', 'setup', '00000000-0000-0000-0000-0000000000a1', now() - interval '1 day', now() + interval '29 days'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000c2',
   'brand_manager', 'setup', '00000000-0000-0000-0000-0000000000a1', now() - interval '31 days', now() - interval '1 day');

-- ---------------------------------------------------------------- opening a run
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select public.create_migration_run('10000000-0000-0000-0000-0000000000aa', 'template-v1', repeat('a', 64)) $$,
  '42501', null, 'setup member whose access expired cannot open a run');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.create_migration_run('10000000-0000-0000-0000-0000000000bb', 'template-v1', repeat('a', 64)) $$,
  '42501', null, 'setup member cannot open a run for a shop they have no grant for');
create temp table run1 as
  select public.create_migration_run('10000000-0000-0000-0000-0000000000aa', 'template-v1', repeat('a', 64)) id;
reset role;
select isnt((select id from run1), null, 'setup member with an active grant opens a run');

-- ---------------------------------------------------------------- the worker's role
select throws_like($$ select pg_temp.as_migrator('select count(*)::text::jsonb from public.menu_items') $$,
  'permission denied for table menu_items', 'migrator cannot read shop tables');
select throws_like($$ select pg_temp.as_migrator('select count(*)::text::jsonb from migration.source_refs') $$,
  'permission denied for table source_refs', 'migrator cannot read import refs');
select ok(not exists (
    select 1 from information_schema.role_table_grants
     where table_schema = 'migration' and grantee in ('anon', 'authenticated', 'PUBLIC'))
  and not has_schema_privilege('authenticated', 'migration', 'usage'),
  'app users have no access to staging or runs');
select ok(not has_function_privilege('migrator', 'public.create_migration_run(uuid, text, text)', 'execute')
         and not has_function_privilege('migrator', 'public.approve_migration_run(uuid, boolean)', 'execute'),
  'migrator cannot open or approve runs');

select pg_temp.stage((select id from run1));

-- ---------------------------------------------------------------- dry run
create temp table dry as select pg_temp.as_migrator(format('select migration.apply_run(%L, ''all'', true)', (select id from run1))) j;
select is((select (j -> 'categories' ->> 'created')::int from dry), 2, 'dry run reports what would be created');
select is((select (j -> 'items' ->> 'created')::int from dry), 2, 'dry run sees the categories it would create before the items');
select is((select count(*)::int from public.menu_categories where tenant_id = '10000000-0000-0000-0000-0000000000aa'), 0,
  'dry run writes nothing');
select throws_ok(format('select pg_temp.as_migrator(%L)', format('select migration.apply_run(%L, ''categories'')', (select id from run1))),
  '42501', null, 'a real apply needs the owner''s approval');

-- ---------------------------------------------------------------- approval
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok(format('select public.approve_migration_run(%L)', (select id from run1)), '42501', null,
  'the setup member cannot approve their own import');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.approve_migration_run((select id from run1), false);
reset role;
select is((pg_temp.as_migrator(format('select migration.apply_run(%L, ''categories'')', (select id from run1))) ->> 'created')::int, 2,
  'categories applied');
select pg_temp.as_migrator(format('select migration.apply_run(%L, %L)', (select id from run1), e))
  from unnest(array['modifiers', 'items', 'tables']) e;
select throws_ok(format('select pg_temp.as_migrator(%L)', format('select migration.apply_run(%L, ''members'')', (select id from run1))),
  '42501', null, 'members need their own approval from the owner');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.approve_migration_run((select id from run1), true);
reset role;
create temp table r1 as select
  pg_temp.as_migrator(format('select migration.apply_run(%L, ''members'')', (select id from run1))) m,
  pg_temp.as_migrator(format('select migration.apply_run(%L, ''sales'')', (select id from run1))) s;

-- ---------------------------------------------------------------- what landed
select is((select count(*)::int from public.menu_items where tenant_id = '10000000-0000-0000-0000-0000000000aa'), 2,
  'two items imported; the one in a missing category is rejected');
select is((select (entities -> 'items' -> 'result' ->> 'rejected')::int from migration.runs where id = (select id from run1)), 2,
  'missing category and unknown branch code are reported');
select is((select o.price from public.menu_item_branch_overrides o join public.menu_items m on m.id = o.menu_item_id
            where m.tenant_id = '10000000-0000-0000-0000-0000000000aa' and m.name = 'กะเพราหมูสับ'), 65.00::numeric, 'branch price lands as an override, in baht');
select is((select count(*)::int from public.modifier_options where tenant_id = '10000000-0000-0000-0000-0000000000aa'), 2,
  'options of a missing group are rejected');
select is((select count(*)::int from public.dining_tables where tenant_id = '10000000-0000-0000-0000-0000000000aa'), 1,
  'table imported into the run''s shop only');
select is((select row(points, imported_from, marketing_consent_at)::text from public.customers where tenant_id = '10000000-0000-0000-0000-0000000000aa' and phone = '+66812345678'),
  row(50, 'template-v1', null::timestamptz)::text, 'member imported with points, source, and no marketing consent');
select is((select sum(delta)::int from public.points_ledger l join public.customers c on c.id = l.customer_id where c.tenant_id = '10000000-0000-0000-0000-0000000000aa' and c.phone = '+66812345678'),
  50, 'imported points go through the ledger');
select is((select count(*)::int from public.legacy_sale_lines where tenant_id = '10000000-0000-0000-0000-0000000000aa' and menu_item_id is not null), 1,
  'sale lines link to the imported menu; unknown dishes keep their name');
select is((select count(*)::int from public.menu_items where tenant_id = '10000000-0000-0000-0000-0000000000bb')
        + (select count(*)::int from public.dining_tables where tenant_id = '10000000-0000-0000-0000-0000000000bb')
        + (select count(*)::int from public.legacy_sales where tenant_id = '10000000-0000-0000-0000-0000000000bb'), 0,
  'the other shop (same branch code) gets nothing');
select is((select count(*)::int from public.audit_log where channel = 'migration' and row_id = (select id::text from run1)), 6,
  'each applied entity is audit-logged against the setup member');

-- ---------------------------------------------------------------- re-run and resume
select is((pg_temp.as_migrator(format('select migration.apply_run(%L, ''items'')', (select id from run1))) ->> 'skipped')::boolean, true,
  'an applied entity is skipped when the run resumes');

-- Someone renames a dish in the app; the next import (new price) must not undo it.
update public.menu_items set name = 'กะเพราหมูสับ (ร้านแก้)' where tenant_id = '10000000-0000-0000-0000-0000000000aa' and name = 'กะเพราหมูสับ';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
create temp table run2 as
  select public.create_migration_run('10000000-0000-0000-0000-0000000000aa', 'template-v1', repeat('c', 64)) id;
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.approve_migration_run((select id from run2), true);
reset role;
select pg_temp.stage((select id from run2), 6500);
create temp table r2 as select pg_temp.apply_all((select id from run2)) j;
select is((select (j -> 'categories' ->> 'created')::int + (j -> 'items' ->> 'created')::int + (j -> 'sales' ->> 'created')::int from r2), 0,
  'a second run creates no duplicates');
select is((select (j -> 'items' ->> 'kept_edits')::int from r2), 1, 'an item edited in the app is kept, and reported');
select is((select name || ' ' || price from public.menu_items where id = migration.ref_id('10000000-0000-0000-0000-0000000000aa', 'template-v1', 'item', 'i-kaprao')),
  'กะเพราหมูสับ (ร้านแก้) 60.00', 'the app''s edit survives the re-run');

-- ---------------------------------------------------------------- expired access mid-way
update public.support_grants set revoked_at = now() where id = '50000000-0000-0000-0000-0000000000c1';
select throws_ok(format('select pg_temp.as_migrator(%L)', format('select migration.apply_run(%L, ''all'', true)', (select id from run2))),
  '42501', null, 'once the owner revokes setup access, nothing more is applied');

-- ---------------------------------------------------------------- reading history
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.legacy_sales), 0, 'another shop''s owner sees none of the imported sales');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.legacy_sales), 1, 'the shop owner sees its imported sales');
reset role;

select * from finish();
rollback;
