-- pgTAP: fixes from the December 2026 database review (migration 000036):
-- menu-only prices, no direct writes on orders / member points / consent,
-- billing limits on direct branch writes, split and merge keep a preset
-- discount's amount, erased members leave no import staging behind, finished
-- runs drop their staging, hot-path indexes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Users: 1 owner, 2 branch manager, 3 waiter
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000003001', 'owner@rf.test'),
  ('00000000-0000-0000-0000-000000003002', 'manager@rf.test'),
  ('00000000-0000-0000-0000-000000003003', 'waiter@rf.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('10000000-0000-0000-0000-000000003001', 'RF', 'rf-1', 'growth', '00000000-0000-0000-0000-000000003001');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('20000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', 'B1', 'B1',
   '{"billing": {"vatMode": "none", "vatRate": 0, "serviceChargeRate": 0}}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000003001', '00000000-0000-0000-0000-000000003002', 'branch_manager', '20000000-0000-0000-0000-000000003001'),
  ('10000000-0000-0000-0000-000000003001', '00000000-0000-0000-0000-000000003003', 'waiter', '20000000-0000-0000-0000-000000003001');
insert into public.menu_items (id, tenant_id, name, price) values
  ('30000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', 'Steak', 450);

create function pg_temp.order_json(p_order uuid, p_item uuid, p_menu uuid, p_price numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '10000000-0000-0000-0000-000000003001',
                                'branch_id', '20000000-0000-0000-0000-000000003001', 'channel', 'takeaway'),
    'items', jsonb_build_array(jsonb_build_object('id', p_item, 'menu_item_id', p_menu, 'name', 'Steak',
                                                  'qty', 1, 'unit_price', p_price))))
$$;

-- ---------------------------------------------------------------------------
-- Prices come from the menu only
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000003003');
select throws_ok(
  $$ select * from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-000000003001',
       '61000000-0000-0000-0000-000000003001', null, 0.01)) $$,
  'P0001', null, 'an item that is not on the menu is refused (no device price)');
select throws_ok(
  $$ select * from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-000000003001',
       '61000000-0000-0000-0000-000000003001', '30000000-0000-0000-0000-000000003999', 0.01)) $$,
  'P0001', null, 'an unknown menu item is refused');
select lives_ok(
  $$ select * from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-000000003002',
       '61000000-0000-0000-0000-000000003002', '30000000-0000-0000-0000-000000003001', 0.01)) $$,
  'a menu item is accepted');
select is((select unit_price from public.order_items where id = '61000000-0000-0000-0000-000000003002'),
  450.00::numeric(12,2), 'and priced from the menu, not the device');

-- ---------------------------------------------------------------------------
-- No direct writes on orders
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update public.orders set note = 'x' where id = '60000000-0000-0000-0000-000000003002' $$,
  '42501', null, 'staff cannot update orders directly');
select throws_ok(
  $$ insert into public.orders (id, tenant_id, branch_id, channel)
     values ('60000000-0000-0000-0000-000000003009', '10000000-0000-0000-0000-000000003001',
             '20000000-0000-0000-0000-000000003001', 'takeaway') $$,
  '42501', null, 'staff cannot insert orders directly');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Members: only name and phone are edited directly
-- ---------------------------------------------------------------------------
insert into public.customers (id, tenant_id, display_name, phone, points) values
  ('70000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', 'Somchai', '0812345678', 10);
select pg_temp.login('00000000-0000-0000-0000-000000003001');
select throws_ok(
  $$ update public.customers set points = 99999 where id = '70000000-0000-0000-0000-000000003001' $$,
  '42501', null, 'points cannot be set without the ledger');
select throws_ok(
  $$ update public.customers set marketing_consent_at = now() where id = '70000000-0000-0000-0000-000000003001' $$,
  '42501', null, 'consent cannot be written by staff');
select lives_ok(
  $$ update public.customers set display_name = 'Somchai J.' where id = '70000000-0000-0000-0000-000000003001' $$,
  'the name can still be corrected');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Billing limits on direct branch writes
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000003002');
select throws_ok(
  $$ update public.branches set settings = jsonb_set(settings, '{billing,serviceChargeRate}', '-0.5')
      where id = '20000000-0000-0000-0000-000000003001' $$,
  'P0001', null, 'a negative service charge is refused');
select throws_ok(
  $$ update public.branches set settings = jsonb_set(settings, '{billing,vatRate}', '5')
      where id = '20000000-0000-0000-0000-000000003001' $$,
  'P0001', null, 'a VAT rate over 10% is refused');
select throws_ok(
  $$ update public.branches set settings = jsonb_set(settings, '{billing,vatMode}', '"sometimes"')
      where id = '20000000-0000-0000-0000-000000003001' $$,
  'P0001', null, 'an unknown VAT mode is refused');
select lives_ok(
  $$ update public.branches set settings = jsonb_set(settings, '{billing,serviceChargeRate}', '0.1')
      where id = '20000000-0000-0000-0000-000000003001' $$,
  'a valid service charge is still accepted');
select lives_ok(
  $$ update public.branches set settings = jsonb_set(settings, '{billing,serviceChargeRate}', '0')
      where id = '20000000-0000-0000-0000-000000003001' $$,
  'and can be set back');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Split and merge keep a preset discount's amount
-- ---------------------------------------------------------------------------
insert into public.discount_presets (id, tenant_id, name, kind, value) values
  ('80000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', '100 off', 'amount', 100);
insert into public.bills (id, tenant_id, branch_id) values
  ('40000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', '20000000-0000-0000-0000-000000003001'),
  ('40000000-0000-0000-0000-000000003002', '10000000-0000-0000-0000-000000003001', '20000000-0000-0000-0000-000000003001');
insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount) values
  ('10000000-0000-0000-0000-000000003001', '40000000-0000-0000-0000-000000003001', 'Set', 2, 500, 1000),
  ('10000000-0000-0000-0000-000000003001', '40000000-0000-0000-0000-000000003002', 'Set', 1, 300, 300);
select app.recalc_bill('40000000-0000-0000-0000-000000003001');
select app.recalc_bill('40000000-0000-0000-0000-000000003002');

create temp table split_ids (id uuid);
grant all on split_ids to authenticated;
select pg_temp.login('00000000-0000-0000-0000-000000003002');
select public.apply_discount_preset('40000000-0000-0000-0000-000000003001', '80000000-0000-0000-0000-000000003001');
select is((select discount from public.bills where id = '40000000-0000-0000-0000-000000003001'), 100.00::numeric(12,2),
  'the preset takes 100 off');
insert into split_ids select unnest(public.split_bill_evenly('40000000-0000-0000-0000-000000003001', 2));
select is((select sum(discount) from public.bills where id in (select id from split_ids)), 100.00::numeric,
  'split in two, the parts share the 100 (not 100 + 50)');
select is((select sum(total) from public.bills where id in (select id from split_ids)), 900.00::numeric,
  'and the parts add up to the original total');
select is((select count(*)::int from public.bills where id in (select id from split_ids) and discount_preset_id is not null), 0,
  'no part keeps the preset');

select public.apply_discount_preset('40000000-0000-0000-0000-000000003002', '80000000-0000-0000-0000-000000003001');
select public.merge_bills('40000000-0000-0000-0000-000000003001', '40000000-0000-0000-0000-000000003002');
select is((select discount from public.bills where id = '40000000-0000-0000-0000-000000003001'),
  150.00::numeric(12,2), 'merging keeps both bills'' discounts (50 + 100)');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- PDPA: erased members leave no staging copy; finished runs drop staging
-- ---------------------------------------------------------------------------
insert into migration.runs (id, tenant_id, source_system, file_hash, created_by) values
  ('90000000-0000-0000-0000-000000003001', '10000000-0000-0000-0000-000000003001', 'template-v1', repeat('a', 64),
   '00000000-0000-0000-0000-000000003001');
insert into migration.stg_members (run_id, source_key, name, phone, points, target_id) values
  ('90000000-0000-0000-0000-000000003001', 'm-1', 'Somchai', '0812345678', 10, '70000000-0000-0000-0000-000000003001'),
  ('90000000-0000-0000-0000-000000003001', 'm-2', 'Other', '0899999999', 0, null);
insert into migration.stg_categories (run_id, source_key, name, sort) values
  ('90000000-0000-0000-0000-000000003001', 'c-1', 'Mains', 1);

select pg_temp.login('00000000-0000-0000-0000-000000003001');
select lives_ok($$ select public.erase_member('70000000-0000-0000-0000-000000003001') $$, 'owner erases a member');
select pg_temp.logout();
select is((select count(*)::int from migration.stg_members where run_id = '90000000-0000-0000-0000-000000003001' and phone = '0812345678'), 0,
  'the member''s imported name and phone are gone from staging');
select is((select count(*)::int from migration.stg_members where run_id = '90000000-0000-0000-0000-000000003001'), 1, 'other staged members stay until the run finishes');

set local role migrator;
select migration.finish_run('90000000-0000-0000-0000-000000003001');
reset role;
select is((select count(*)::int from migration.stg_members where run_id = '90000000-0000-0000-0000-000000003001')
          + (select count(*)::int from migration.stg_categories where run_id = '90000000-0000-0000-0000-000000003001'), 0,
  'finishing a run clears its staging rows');

select ok(
  exists (select 1 from pg_indexes where indexname = 'role_assignments_user_idx')
  and exists (select 1 from pg_indexes where indexname = 'payments_confirmed_at_idx')
  and exists (select 1 from pg_indexes where indexname = 'audit_log_row_idx'),
  'hot-path indexes exist');

select * from finish();
rollback;
