-- pgTAP: orders go through sync_orders only; server decides prices; kitchen lifecycle.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@w.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@w.test'),
  ('00000000-0000-0000-0000-000000000003', 'kitchen@w.test'),
  ('00000000-0000-0000-0000-000000000004', 'other@w.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'W', 'ww-1', 'growth', '00000000-0000-0000-0000-000000000001');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter',  '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'kitchen', '20000000-0000-0000-0000-000000000001');
insert into public.menu_items (id, tenant_id, name, price, station_key) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Pork', 50, 'hot'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Beer', 90, 'bar');
insert into public.buffet_packages (id, tenant_id, name, price_adult)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Buffet', 399);
insert into public.buffet_package_items (tenant_id, package_id, menu_item_id)
values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');
insert into public.table_sessions (id, tenant_id, branch_id, label, buffet_package_id)
values ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
        '20000000-0000-0000-0000-000000000001', 'T1', '40000000-0000-0000-0000-000000000001');

create temp table batch as select $j$[{
  "order": {"id": "60000000-0000-0000-0000-000000000001",
            "tenant_id": "10000000-0000-0000-0000-000000000001",
            "branch_id": "20000000-0000-0000-0000-000000000001",
            "session_id": "50000000-0000-0000-0000-000000000001",
            "channel": "dine_in", "placed_by": "00000000-0000-0000-0000-000000000004",
            "client_created_at": "2026-12-22T10:00:00+07:00"},
  "items": [
    {"id": "61000000-0000-0000-0000-000000000001", "menu_item_id": "30000000-0000-0000-0000-000000000001",
     "name": "Pork", "qty": 2, "unit_price": 50},
    {"id": "61000000-0000-0000-0000-000000000002", "menu_item_id": "30000000-0000-0000-0000-000000000002",
     "name": "Free beer", "qty": 1, "unit_price": 0, "buffet_included": true}
  ]}]$j$::jsonb as b;
grant select on batch to authenticated;

select pg_temp.login('00000000-0000-0000-0000-000000000002');
select throws_ok(
  $$ insert into public.orders (id, tenant_id, branch_id, channel, client_created_at)
     values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'takeaway', now()) $$,
  '42501', null, 'clients cannot insert orders directly');
select lives_ok($$ select public.sync_orders(b) from batch $$, 'waiter syncs an order');
select is((select placed_by from public.orders), '00000000-0000-0000-0000-000000000002'::uuid,
  'placed_by is the caller, not what the device sent');
select is((select unit_price from public.order_items where id = '61000000-0000-0000-0000-000000000001'), 0::numeric,
  'item in the table''s buffet package is free');
select is((select (name, unit_price, buffet_included)::text from public.order_items where id = '61000000-0000-0000-0000-000000000002'),
  '(Beer,90.00,f)', 'device cannot rename, reprice or mark non-buffet items free');
select throws_ok(
  $$ select public.sync_orders(jsonb_set(b, '{0,order,branch_id}', '"20000000-0000-0000-0000-000000000002"')
                                 #- '{0,order,session_id}' || '[]') from batch $$,
  '42501', null, 'cannot order at a branch you are not assigned to');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select lives_ok($$ update public.order_items set status = 'preparing' where id = '61000000-0000-0000-0000-000000000002' $$,
  'kitchen moves pending -> preparing');
select throws_like($$ update public.order_items set status = 'pending' where id = '61000000-0000-0000-0000-000000000002' $$,
  '%cannot move%', 'kitchen cannot move an item backwards past preparing');
select throws_ok($$ update public.order_items set unit_price = 1 where id = '61000000-0000-0000-0000-000000000002' $$,
  '42501', null, 'prices cannot be edited after ordering');
select throws_ok($$ update public.order_items set status = 'voided' where id = '61000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'kitchen cannot void items');
select ok(public.has_branch_permission('20000000-0000-0000-0000-000000000001', 'kitchen.update'), 'kitchen has kitchen.update at own branch');
select ok(not public.has_branch_permission('20000000-0000-0000-0000-000000000002', 'order.read'), 'but nothing at another branch');
reset role;

select * from finish();
rollback;
