-- pgTAP: table sessions (seat, double-seat guard, merge, close) and QR self-order.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@q.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@q.test'),
  ('00000000-0000-0000-0000-000000000003', 'cashier@q.test'),
  ('00000000-0000-0000-0000-000000000004', 'waiter-b2@q.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'Q', 'qq-1', 'growth', '00000000-0000-0000-0000-000000000001');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter',  '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'cashier', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'waiter',  '20000000-0000-0000-0000-000000000002');
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T1', '90000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T2', '90000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T3', '90000000-0000-0000-0000-000000000003');
insert into public.menu_items (id, tenant_id, name, price) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Rice', 50),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Sold out', 70);
insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, available)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', false);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Seating
-- ---------------------------------------------------------------------------
select pg_temp.anon();
select is((public.qr_menu('90000000-0000-0000-0000-000000000001') ->> 'orderingOpen')::boolean, false,
  'QR menu loads before seating, but ordering is closed');
select throws_like(
  $$ select public.qr_place_order('90000000-0000-0000-0000-000000000001', gen_random_uuid(),
       '[{"id":"50000000-0000-0000-0000-000000000009","menu_item_id":"40000000-0000-0000-0000-000000000001","qty":1}]') $$,
  '%เรียกพนักงาน%', 'customers cannot order at a table staff have not opened');
select throws_ok($$ select * from public.table_sessions $$, '42501', null, 'anonymous users cannot read sessions');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000002');  -- waiter B1
insert into ids select 's1', public.open_table_session('20000000-0000-0000-0000-000000000001',
  array['30000000-0000-0000-0000-000000000001']::uuid[], 2);
select is((select label from public.table_sessions where id = (select v from ids where k = 's1')), 'T1', 'waiter seats T1');
select throws_like(
  $$ select public.open_table_session('20000000-0000-0000-0000-000000000001', array['30000000-0000-0000-0000-000000000001']::uuid[], 2) $$,
  '%มีลูกค้าอยู่แล้ว%', 'a table cannot be seated twice');
select throws_ok(
  $$ insert into public.table_sessions (tenant_id, branch_id, label) values
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'X') $$,
  '42501', null, 'sessions cannot be written directly');
insert into ids select 's2', public.open_table_session('20000000-0000-0000-0000-000000000001',
  array['30000000-0000-0000-0000-000000000002']::uuid[], 3, 1);
select lives_ok(
  $$ select public.add_table_to_session((select v from ids where k = 's2'), '30000000-0000-0000-0000-000000000003') $$,
  'add a free table to a party');
select is((select label from public.table_sessions where id = (select v from ids where k = 's2')), 'T2+T3', 'label follows its tables');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000004');  -- waiter at B2
select throws_ok(
  $$ select public.open_table_session('20000000-0000-0000-0000-000000000001', array['30000000-0000-0000-0000-000000000003']::uuid[], 1) $$,
  '42501', null, 'staff of another branch cannot seat here');
select is(public.branch_floor('20000000-0000-0000-0000-000000000001') -> 'tables', '[]'::jsonb, 'nor see its floor');
reset role;

-- ---------------------------------------------------------------------------
-- QR ordering
-- ---------------------------------------------------------------------------
select pg_temp.anon();
select is((public.qr_menu('90000000-0000-0000-0000-000000000001') ->> 'orderingOpen')::boolean, true, 'ordering opens once seated');
select is(jsonb_array_length(public.qr_menu('90000000-0000-0000-0000-000000000001') -> 'items'), 1, 'sold-out items are hidden');
select is(
  public.qr_place_order('90000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
    '[{"id":"61000000-0000-0000-0000-000000000001","menu_item_id":"40000000-0000-0000-0000-000000000001","qty":2,"unit_price":0.01,"name":"x"}]') ->> 'inserted',
  'true', 'customer orders by QR');
select is(
  public.qr_place_order('90000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
    '[{"id":"61000000-0000-0000-0000-000000000001","menu_item_id":"40000000-0000-0000-0000-000000000001","qty":2}]') ->> 'inserted',
  'false', 'resending the same QR order is a no-op');
select throws_like(
  $$ select public.qr_place_order('90000000-0000-0000-0000-000000000001', gen_random_uuid(),
       '[{"id":"61000000-0000-0000-0000-000000000002","menu_item_id":"40000000-0000-0000-0000-000000000002","qty":1}]') $$,
  '%หมดแล้ว%', 'sold-out items are refused');
select is(jsonb_array_length(public.qr_session_orders('90000000-0000-0000-0000-000000000001')), 1, 'customer sees their table''s orders');
select throws_like($$ select public.qr_menu(gen_random_uuid()) $$, '%ไม่พบโต๊ะ%', 'unknown QR token');
reset role;

select is((select (channel, unit_price, placed_by is null)::text from public.orders o join public.order_items i on i.order_id = o.id
            where o.id = '60000000-0000-0000-0000-000000000001'),
  '(qr,50.00,t)', 'QR order: channel qr, server price, no staff placer');

-- ---------------------------------------------------------------------------
-- Merge and close
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.merge_table_sessions((select v from ids where k = 's2'), (select v from ids where k = 's1')) $$,
  'merge T1 into T2+T3');
select is((select (label, guests_adult, (select count(*) from public.orders where session_id = s.id))::text
             from public.table_sessions s where id = (select v from ids where k = 's2')),
  '(T1+T2+T3,5,1)', 'merged party has all tables, guests and orders');
select throws_ok($$ select public.close_table_session((select v from ids where k = 's2')) $$,
  '42501', null, 'waiters cannot close (checkout) a table');
reset role;

select * from finish();
rollback;
