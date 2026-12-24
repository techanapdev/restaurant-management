-- pgTAP: tenant isolation, RBAC scopes and rank, transfers, loans, support
-- grants with audit, partner hand-over, branch quota, idempotent order sync.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- ---------------------------------------------------------------------------
-- Helpers and fixtures (fixtures are inserted as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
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
grant execute on function pg_temp.login(uuid), pg_temp.logout() to authenticated;

-- users: a* platform, b* tenant A, c* tenant B, d* partner
-- A plan with one price for the whole shop and room for one branch.
update public.plans set per_branch = false, branch_quota = 1 where key = 'starter';
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@platform.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'sales@platform.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-a@shop.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'area-a@shop.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'mgr-a1@shop.test'),
  ('00000000-0000-0000-0000-0000000000b4', 'mgr-a2@shop.test'),
  ('00000000-0000-0000-0000-0000000000b5', 'cashier-a1@shop.test'),
  ('00000000-0000-0000-0000-0000000000b6', 'waiter-a1@shop.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'owner-b@shop.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'partner@reseller.test');

insert into public.platform_staff (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin'),
  ('00000000-0000-0000-0000-0000000000a2', 'sales');

insert into public.partners (id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Reseller');
insert into public.partner_members (partner_id, user_id)
values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1');

insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Shop A', 'shop-a', 'growth',
   '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000f1', 'partner'),
  ('10000000-0000-0000-0000-00000000000b', 'Shop B', 'shop-b', 'starter',
   '00000000-0000-0000-0000-0000000000c1', null, 'platform');

insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'A1', 'A1'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'A2', 'A2'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'B1', 'B1');

insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b2', 'area_manager',   '20000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b2', 'area_manager',   '20000000-0000-0000-0000-0000000000a2'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b3', 'branch_manager', '20000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b4', 'branch_manager', '20000000-0000-0000-0000-0000000000a2'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b5', 'cashier',        '20000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b6', 'waiter',         '20000000-0000-0000-0000-0000000000a1');

insert into public.menu_items (id, tenant_id, name, price) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Pad Thai', 80);

-- ---------------------------------------------------------------------------
-- Owner sync and tenant isolation
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.role_assignments
    where user_id = '00000000-0000-0000-0000-0000000000b1' and role_key = 'owner' and ends_at is null),
  1, 'setting tenants.owner_user_id creates the owner assignment');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select results_eq($$ select id from public.tenants $$,
  $$ values ('10000000-0000-0000-0000-00000000000a'::uuid) $$,
  'owner A sees only tenant A');
select is((select count(*)::int from public.branches), 2, 'owner A sees both of their branches');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Branch staff scope
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b5');
select is((select count(*)::int from public.branches), 2, 'cashier sees the branch list of their tenant');
select is((select count(*)::int from public.role_assignments), 1, 'cashier sees only their own assignment');
select is((select count(*)::int from public.menu_items), 1, 'cashier can read the brand menu');
select throws_ok(
  $$ insert into public.branches (tenant_id, name, code) values ('10000000-0000-0000-0000-00000000000a', 'X', 'X') $$,
  '42501', null, 'cashier cannot create branches');
select throws_ok(
  $$ update public.tenants set plan_key = 'chain' $$,
  '42501', null, 'members cannot change their plan');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Assigning roles: scope + rank
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b3');  -- branch manager A1
select lives_ok(
  $$ insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
     values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b6', 'kitchen', '20000000-0000-0000-0000-0000000000a1') $$,
  'branch manager can give a lower role at their branch');
select throws_ok(
  $$ insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
     values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b6', 'waiter', '20000000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'branch manager cannot assign at another branch');
select throws_ok(
  $$ insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
     values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b6', 'branch_manager', '20000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'branch manager cannot grant their own rank');
select is(
  (select count(*)::int from public.role_assignments where branch_id = '20000000-0000-0000-0000-0000000000a2'),
  0, 'branch manager A1 cannot see A2 staff');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');  -- area manager A1+A2
select throws_like(
  $$ insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
     values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b5', 'cashier', '20000000-0000-0000-0000-0000000000a2') $$,
  '%one branch%', 'frontline staff cannot hold permanent roles at two branches');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Transfer: A1 manager requests, area manager (covers both) approves
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b3');
select lives_ok(
  $$ select public.request_staff_transfer('00000000-0000-0000-0000-0000000000b5',
             '20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a2', 'permanent') $$,
  'source branch manager requests a transfer');
select throws_ok(
  $$ select public.decide_transfer((select id from public.staff_transfer_requests where user_id = '00000000-0000-0000-0000-0000000000b5' and status = 'pending'), true) $$,
  'PT404', null, 'source manager cannot approve (does not cover destination)');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ select public.decide_transfer((select id from public.staff_transfer_requests where user_id = '00000000-0000-0000-0000-0000000000b5' and status = 'pending'), true) $$,
  'area manager covering both branches approves');
select pg_temp.logout();

select results_eq(
  $$ select branch_id from public.role_assignments
      where user_id = '00000000-0000-0000-0000-0000000000b5' and ends_at is null $$,
  $$ values ('20000000-0000-0000-0000-0000000000a2'::uuid) $$,
  'cashier now works at A2');
select is(
  (select ended_reason from public.role_assignments
    where user_id = '00000000-0000-0000-0000-0000000000b5' and branch_id = '20000000-0000-0000-0000-0000000000a1'),
  'transfer', 'old A1 assignment is kept as history');

-- ---------------------------------------------------------------------------
-- One-shift loan by destination manager
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b4');  -- manager A2
select lives_ok(
  $$ select public.loan_staff('00000000-0000-0000-0000-0000000000b6', '20000000-0000-0000-0000-0000000000a2', 'waiter', now() + interval '8 hours') $$,
  'destination manager borrows a waiter for one shift');
select throws_like(
  $$ select public.loan_staff('00000000-0000-0000-0000-0000000000b6', '20000000-0000-0000-0000-0000000000a2', 'waiter', now() + interval '3 days') $$,
  '%one shift%', 'loans cannot outlast a shift');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000b6');
select ok('20000000-0000-0000-0000-0000000000a2' in (select app.my_branch_ids('order.write')),
  'borrowed waiter can take orders at A2 during the loan');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Support access: time-boxed, logged on whose behalf
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');  -- our sales staff
select is((select count(*)::int from public.menu_items), 0, 'platform staff cannot read tenant data without a grant');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');  -- owner A
select lives_ok(
  $$ select public.grant_support_access('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2',
                                       'brand_manager', now() + interval '2 days', 'menu setup') $$,
  'owner grants our sales team time-boxed access');
select throws_like(
  $$ select public.grant_support_access('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1',
                                       'brand_manager', now() + interval '2 days', 'x') $$,
  '%platform staff or the managing partner%', 'support access cannot go to outsiders');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.menu_items), 1, 'with a grant, sales staff can read the menu');
select lives_ok($$ update public.menu_items set price = 90 where id = '30000000-0000-0000-0000-0000000000a1' $$,
  'with a grant, sales staff can edit the menu');
select pg_temp.logout();

select isnt(
  (select via_grant_id from public.audit_log
    where table_name = 'menu_items' and action = 'update' order by id desc limit 1),
  null, 'the edit is logged with the support grant it was made under');

-- ---------------------------------------------------------------------------
-- Partner sees only tenants it manages; hand-over removes access
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is((select count(*)::int from public.tenants), 1, 'partner sees the tenant it manages');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.take_over_tenant('10000000-0000-0000-0000-00000000000a') $$,
  'platform admin takes over a partner-managed tenant');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is((select count(*)::int from public.tenants), 0, 'partner loses access after hand-over');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Branch quota from plan
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');  -- owner B, starter = 1 branch
select throws_like(
  $$ insert into public.branches (tenant_id, name, code) values ('10000000-0000-0000-0000-00000000000b', 'B2', 'B2') $$,
  '%branch quota%', 'plan quota limits branches');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Offline order sync is idempotent and tenant-isolated
-- ---------------------------------------------------------------------------
create temp table batch as select $j$[{
  "order": {"id": "50000000-0000-0000-0000-000000000001",
            "tenant_id": "10000000-0000-0000-0000-00000000000a",
            "branch_id": "20000000-0000-0000-0000-0000000000a2",
            "channel": "takeaway", "pay_timing": "before",
            "device_id": "pos-1", "client_created_at": "2026-12-22T10:00:00+07:00"},
  "items": [
    {"id": "51000000-0000-0000-0000-000000000001", "menu_item_id": "30000000-0000-0000-0000-0000000000a1",
     "name": "Pad Thai", "qty": 2, "unit_price": 90},
    {"id": "51000000-0000-0000-0000-000000000002", "menu_item_id": "30000000-0000-0000-0000-0000000000a1",
     "name": "Pad Thai", "qty": 1, "unit_price": 15}
  ]}]$j$::jsonb as b;
grant select on batch to authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000b5');  -- cashier, now at A2
select public.sync_orders(b) from batch;
select public.sync_orders(b) from batch;
select is((select count(*)::int from public.orders), 1, 'replaying the same queue creates the order once');
select is((select count(*)::int from public.order_items), 2, 'and its items once');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.orders), 0, 'another tenant cannot see the order');
select pg_temp.logout();

select * from finish();
rollback;
