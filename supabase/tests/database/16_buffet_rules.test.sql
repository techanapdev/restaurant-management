-- pgTAP: buffet prices (branch override, weekend), the QR dish limit per
-- round (staff are not limited) and the leftover-food charge.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000006a', 'owner6@shop.test'),
  ('00000000-0000-0000-0000-00000000006b', 'manager6@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status)
values ('00000000-0000-0000-0000-0000000006f0', 'ชาบูหก', 'shabu-six', 'growth', '00000000-0000-0000-0000-00000000006a', 'active');
insert into public.branches (id, tenant_id, name, code, timezone)
values ('00000000-0000-0000-0000-0000000006b0', '00000000-0000-0000-0000-0000000006f0', 'สาขาหก', 'SIX', 'Asia/Bangkok');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
values ('00000000-0000-0000-0000-0000000006f0', '00000000-0000-0000-0000-00000000006b', 'branch_manager', '00000000-0000-0000-0000-0000000006b0');
insert into public.menu_items (id, tenant_id, name, price) values
  ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006f0', 'หมูสไลซ์', 60),
  ('00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-0000000006f0', 'โค้ก', 25);
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values
  ('00000000-0000-0000-0000-0000000006d1', '00000000-0000-0000-0000-0000000006f0', '00000000-0000-0000-0000-0000000006b0', 'A1',
   '00000000-0000-0000-0000-0000000006c1');

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon;

select pg_temp.login('00000000-0000-0000-0000-00000000006a');
select lives_ok($$ insert into ids values ('pkg', public.save_buffet_package('00000000-0000-0000-0000-0000000006f0',
  '{"name":"ชาบูหมู","durationMinutes":90,"priceAdult":299,"priceChild":199,"weekendPriceAdult":349,
    "rules":{"roundMinutes":15,"maxItemsPerRound":3,"leftoverFeePer100g":50},
    "itemIds":["00000000-0000-0000-0000-0000000006e1"]}')) $$, 'the owner saves a package with weekend price and rules');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000006b');
select throws_ok($$ select public.save_buffet_package('00000000-0000-0000-0000-0000000006f0', '{"name":"x"}') $$,
  'PT403', null, 'a branch manager cannot edit the brand package');
select lives_ok($$ select public.set_buffet_branch_price('00000000-0000-0000-0000-0000000006b0', (select v from ids where k = 'pkg'),
  '{"priceAdult":279}') $$, 'but can set their branch''s price');
select ok(not has_table_privilege('authenticated', 'public.buffet_package_branch_prices', 'insert'),
  'branch prices are written only through the function');
select pg_temp.logout();

select results_eq($$ select adult, child, weekend from app.buffet_head_prices((select v from ids where k = 'pkg'),
  '00000000-0000-0000-0000-0000000006b0', '2026-12-23 12:00+07') $$,
  $$ values (279.00::numeric, 199.00::numeric, false) $$, 'weekday: the branch adult price, the brand child price');
select results_eq($$ select adult, child, weekend from app.buffet_head_prices((select v from ids where k = 'pkg'),
  '00000000-0000-0000-0000-0000000006b0', '2026-12-26 12:00+07') $$,
  $$ values (349.00::numeric, 199.00::numeric, true) $$, 'Saturday: the brand weekend price');

select pg_temp.login('00000000-0000-0000-0000-00000000006b');
insert into ids select 's', public.open_table_session('00000000-0000-0000-0000-0000000006b0',
  array['00000000-0000-0000-0000-0000000006d1']::uuid[], 2, 1, (select v from ids where k = 'pkg'));
select pg_temp.logout();

create function pg_temp.qr(p_order uuid, p_item uuid, p_qty int) returns jsonb language sql as $$
  select public.qr_place_order('00000000-0000-0000-0000-0000000006c1', p_order,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', p_item, 'qty', p_qty)))
$$;
grant execute on function pg_temp.qr to anon;

set local role anon;
select lives_ok($$ select pg_temp.qr('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-0000000006e1', 2) $$,
  'a customer orders 2 buffet dishes');
select throws_like($$ select pg_temp.qr('00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-0000000006e1', 2) $$,
  '%รอบนี้เหลือ 1 จาน%', 'more than the round allows is refused');
select lives_ok($$ select pg_temp.qr('00000000-0000-0000-0000-000000000603', '00000000-0000-0000-0000-0000000006e2', 5) $$,
  'paid extras are not limited');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000006b');
select lives_ok($$ select public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', '00000000-0000-0000-0000-000000000604', 'tenant_id', '00000000-0000-0000-0000-0000000006f0',
                                'branch_id', '00000000-0000-0000-0000-0000000006b0', 'channel', 'dine_in',
                                'session_id', (select v from ids where k = 's')),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000006e1',
                                'qty', 5, 'unit_price', 0))))) $$, 'staff can add beyond the limit (override)');
select pg_temp.logout();
select is((public.qr_menu('00000000-0000-0000-0000-0000000006c1') #>> '{session,buffet,round,remaining}')::int, 1,
  'staff dishes do not use up the customers'' round');

select pg_temp.login('00000000-0000-0000-0000-00000000006b');
insert into ids select 'bill', public.set_leftover((select v from ids where k = 's'), 250);
select results_eq($$ select qty, unit_price, amount from public.bill_lines where bill_id = (select v from ids where k = 'bill') and kind = 'leftover' $$,
  $$ values (3::numeric, 50.00::numeric, 150.00::numeric) $$, '250 g of leftovers: 3 started 100 g at 50');
select is((select unit_price from public.bill_lines where bill_id = (select v from ids where k = 'bill') and kind = 'buffet' and description like '%ผู้ใหญ่%'),
  (select case when app.is_weekend('00000000-0000-0000-0000-0000000006b0', now()) then 349.00 else 279.00 end)::numeric,
  'per-head charge uses the branch price for the day');
select public.set_leftover((select v from ids where k = 's'), 0);
select is((select count(*)::int from public.bill_lines where bill_id = (select v from ids where k = 'bill') and kind = 'leftover'), 0,
  'clearing the weight removes the charge');
select pg_temp.logout();

select * from finish();
rollback;
