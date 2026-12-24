-- pgTAP: slips the POS printed itself are not printed again, screens say they are open,
-- a guest learns when the shop can't be reached, and platform notices.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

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
  ('66000000-0000-0000-0000-000000000001', 'owner@s66.test'),
  ('66000000-0000-0000-0000-000000000002', 'cashier@s66.test'),
  ('66000000-0000-0000-0000-000000000003', 'kitchen@s66.test'),
  ('66000000-0000-0000-0000-000000000004', 'other@s66.test'),
  ('66000000-0000-0000-0000-000000000005', 'admin@s66.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('66000000-0000-0000-0000-00000000000a', 'ร้านหกหก', 's66', 'growth', '66000000-0000-0000-0000-000000000001', 'active'),
  ('66000000-0000-0000-0000-00000000000b', 'ร้านอื่น', 's66b', 'growth', '66000000-0000-0000-0000-000000000004', 'active');
insert into public.branches (id, tenant_id, name, code) values
  ('66000000-0000-0000-0000-0000000000b1', '66000000-0000-0000-0000-00000000000a', 'B1', 'B1'),
  ('66000000-0000-0000-0000-0000000000b2', '66000000-0000-0000-0000-00000000000a', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('66000000-0000-0000-0000-00000000000a', '66000000-0000-0000-0000-000000000002', 'cashier', '66000000-0000-0000-0000-0000000000b1'),
  ('66000000-0000-0000-0000-00000000000a', '66000000-0000-0000-0000-000000000003', 'kitchen', '66000000-0000-0000-0000-0000000000b1');
insert into public.platform_staff (user_id, role, active) values ('66000000-0000-0000-0000-000000000005', 'admin', true);
insert into public.kitchen_stations (tenant_id, branch_id, key, name, output, printer) values
  ('66000000-0000-0000-0000-00000000000a', '66000000-0000-0000-0000-0000000000b1', 'hot', 'ครัวร้อน', 'printer', '{"host": "192.168.1.50", "port": 9100, "width": 80}');
insert into public.menu_items (id, tenant_id, name, price, station_key)
values ('66000000-0000-0000-0000-0000000000e1', '66000000-0000-0000-0000-00000000000a', 'ข้าวผัด', 50, 'hot');
insert into public.print_bridges (id, tenant_id, branch_id, name, token_hash, last_seen_at)
values ('66000000-0000-0000-0000-0000000000f1', '66000000-0000-0000-0000-00000000000a', '66000000-0000-0000-0000-0000000000b1', 'หลังร้าน', repeat('6', 64), now() - interval '20 hours');
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values
  ('66000000-0000-0000-0000-0000000000d1', '66000000-0000-0000-0000-00000000000a', '66000000-0000-0000-0000-0000000000b1', 'T1', '66000000-0000-0000-0000-0000000000c1');

create function pg_temp.place(n int, p_printed timestamptz) returns boolean language sql as $$
  select inserted from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'where', 'กลับบ้าน',
    'order', jsonb_build_object('id', ('66000000-0000-0000-0000-00000000010' || n)::uuid, 'tenant_id', '66000000-0000-0000-0000-00000000000a',
                                'branch_id', '66000000-0000-0000-0000-0000000000b1', 'channel', 'takeaway', 'ticket_printed_at', p_printed),
    'items', jsonb_build_array(jsonb_build_object('id', ('66000000-0000-0000-0000-00000000020' || n)::uuid,
      'menu_item_id', '66000000-0000-0000-0000-0000000000e1', 'qty', 1, 'unit_price', 1)))))
$$;
create function pg_temp.jobs(n int) returns int language sql security definer as $$
  select count(*)::int from public.print_jobs where order_id = ('66000000-0000-0000-0000-00000000010' || n)::uuid
$$;
create function pg_temp.seen(p_ago interval) returns void language sql security definer as $$
  update public.branch_screens set last_seen_at = now() - p_ago where branch_id = '66000000-0000-0000-0000-0000000000b1'
$$;
create function pg_temp.guest_warned() returns boolean language sql as $$
  select public.qr_shop_unreachable('66000000-0000-0000-0000-0000000000c1')
$$;

-- 1. Slips. -------------------------------------------------------------------
select pg_temp.login('66000000-0000-0000-0000-000000000002');
select ok(pg_temp.place(1, null), 'an ordinary order is stored');
select is(pg_temp.jobs(1), 1, 'and the bridge prints its slip');
select ok((select ticket_printed_at is null from public.orders where id = '66000000-0000-0000-0000-000000000101'), 'it is not marked as printed by the POS');
select ok(pg_temp.place(2, now() - interval '5 minutes'), 'an order whose slip the POS printed is stored');
select is(pg_temp.jobs(2), 0, 'and the bridge does not print it again');
select is((select ticket_printed_at from public.orders where id = '66000000-0000-0000-0000-000000000102'), now() - interval '5 minutes', 'when it was printed is kept');
select is((select count(*)::int from public.order_items where order_id = '66000000-0000-0000-0000-000000000102' and status = 'pending'), 1, 'the kitchen display still gets it');
select ok(not pg_temp.place(2, null), 'a resend changes nothing');
select is(pg_temp.jobs(2), 0, 'and prints nothing');
select ok(pg_temp.place(3, now() + interval '3 days'), 'a device with a wrong clock is accepted');
select ok((select ticket_printed_at <= now() from public.orders where id = '66000000-0000-0000-0000-000000000103'), 'but not a time in the future');

-- 2. Screens. -----------------------------------------------------------------
select pg_temp.anon();
select is(pg_temp.guest_warned(), false, 'nothing seen in 12 hours: unknown, no warning');
select throws_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b1', 'pos', 'x') $$, '42501', null, 'a guest cannot pose as a screen');
select pg_temp.login('66000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b1', 'pos', 'pos-1') $$, 'the cashier''s POS says it is open');
select lives_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b1', 'pos', 'pos-1') $$, 'and again');
select throws_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b2', 'pos', 'pos-1') $$, 'PT404', null, 'not at a branch they do not work at');
select throws_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b1', 'fridge', 'pos-1') $$, '23514', null, 'only known screens');
select throws_ok($$ select count(*) from public.branch_screens $$, '42501', null, 'the table itself is closed');
select pg_temp.login('66000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.touch_branch_screen('66000000-0000-0000-0000-0000000000b1', 'kitchen', 'kds-1') $$, 'the kitchen display too');
select throws_ok($$ select public.branch_connection_status('66000000-0000-0000-0000-0000000000b1') $$, 'PT403', null, 'a cook does not see the branch''s status page');

select pg_temp.anon();
select is(pg_temp.guest_warned(), false, 'screens connected: no warning');
select pg_temp.seen('5 minutes');
select is(pg_temp.guest_warned(), true, 'every screen quiet for 5 minutes: the guest is told');
select pg_temp.seen('13 hours');
select is(pg_temp.guest_warned(), false, 'closed since yesterday: no warning');
select is(public.qr_shop_unreachable(gen_random_uuid()), false, 'an unknown code learns nothing');
select throws_ok($$ select app.branch_unreachable('66000000-0000-0000-0000-0000000000b1') $$, '42501', null, 'guests cannot ask by branch');

select pg_temp.seen('1 minute');
select pg_temp.login('66000000-0000-0000-0000-000000000001');
select is(jsonb_array_length(public.branch_connection_status('66000000-0000-0000-0000-0000000000b1') -> 'screens'), 2, 'the owner sees each screen once');
select is(public.branch_connection_status('66000000-0000-0000-0000-0000000000b1') #>> '{bridges,0,name}', 'หลังร้าน', 'the bridge');
select is((public.branch_connection_status('66000000-0000-0000-0000-0000000000b1') ->> 'offlineOrders')::int, 2, 'and orders handed to the kitchen by the POS');
select pg_temp.login('66000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.branch_connection_status('66000000-0000-0000-0000-0000000000b1') $$, 'PT404', null, 'another shop does not');

-- 3. Notices. -----------------------------------------------------------------
select throws_ok($$ select public.save_system_notice(null, 'ระบบล่ม', '', 'outage', false) $$, '42501', null, 'a shop owner cannot announce');
select pg_temp.login('66000000-0000-0000-0000-000000000005');
create temp table n as select public.save_system_notice(null, ' พิมพ์ช้า 66 ', 'กำลังแก้', 'degraded', false) as id;
grant select on n to anon;
select throws_ok($$ select public.save_system_notice(null, 'พิมพ์ช้า', '', 'meh', false) $$, '23514', null, 'only known severities');
select throws_ok($$ select public.save_system_notice(gen_random_uuid(), 'พิมพ์ช้า', '', 'outage', false) $$, 'PT404', null, 'a missing notice cannot be changed');
select pg_temp.anon();
select is((select x ->> 'title' from jsonb_array_elements(public.system_notices_public()) x where x ->> 'id' = (select id::text from n)), 'พิมพ์ช้า 66', 'anyone reads it');
select throws_ok($$ select public.save_system_notice((select id from n), 'x x x', '', 'outage', true) $$, '42501', null, 'but not change it');
select pg_temp.login('66000000-0000-0000-0000-000000000005');
select public.save_system_notice((select id from n), 'พิมพ์ช้า 66', 'แก้แล้ว', 'degraded', true);
select ok((select x ->> 'resolvedAt' is not null from jsonb_array_elements(public.system_notices_public()) x where x ->> 'id' = (select id::text from n)), 'closing it keeps it in the history');
reset role;
select is((select count(*)::int from public.branch_screens where branch_id = '66000000-0000-0000-0000-0000000000b1'), 2, 'one row per screen and device');

select * from finish();
rollback;
