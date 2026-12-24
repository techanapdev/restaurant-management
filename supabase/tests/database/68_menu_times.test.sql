-- pgTAP: menus by time of day, and changing many dishes at once.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email, aud, role) values
  ('68000000-0000-0000-0000-000000000001', 'owner68@test.local', 'authenticated', 'authenticated'),
  ('68000000-0000-0000-0000-000000000002', 'cashier68@test.local', 'authenticated', 'authenticated'),
  ('68000000-0000-0000-0000-000000000003', 'other68@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('68000000-0000-0000-0000-0000000000a1', 'ร้าน 68', 'shop-68', 'growth', '68000000-0000-0000-0000-000000000001', 'active'), ('68000000-0000-0000-0000-0000000000a2', 'ร้านอื่น 68', 'shop-68b', 'growth', '68000000-0000-0000-0000-000000000003', 'active');
insert into public.branches (id, tenant_id, name, code) values
  ('68000000-0000-0000-0000-0000000000b1', '68000000-0000-0000-0000-0000000000a1', 'หลัก', 'MAIN');
insert into public.role_assignments (tenant_id, branch_id, user_id, role_key, kind) values
  ('68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000b1', '68000000-0000-0000-0000-000000000002', 'cashier', 'permanent');
insert into public.menu_categories (id, tenant_id, name) values
  ('68000000-0000-0000-0000-0000000000c1', '68000000-0000-0000-0000-0000000000a1', 'อาหารเช้า'),
  ('68000000-0000-0000-0000-0000000000c2', '68000000-0000-0000-0000-0000000000a1', 'จานหลัก'),
  ('68000000-0000-0000-0000-0000000000c9', '68000000-0000-0000-0000-0000000000a2', 'ของร้านอื่น');
insert into public.menu_items (id, tenant_id, category_id, name, price, takeaway_price) values
  ('68000000-0000-0000-0000-0000000000d1', '68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000c1', 'ข้าวต้ม', 60, null),
  ('68000000-0000-0000-0000-0000000000d2', '68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000c1', 'ไข่กระทะ', 80, 85),
  ('68000000-0000-0000-0000-0000000000d3', '68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000c2', 'ผัดไทย', 90, null);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- The clock. 21 Dec 2026 is a Monday; Bangkok is UTC+7.
create function pg_temp.sold(p_days text, p_start text, p_end text, p_at text) returns boolean language sql as $$
  select app.on_sale(jsonb_build_array(jsonb_build_object('days', p_days::jsonb, 'start', p_start, 'end', p_end)), (p_at || '+07')::timestamptz, 'Asia/Bangkok')
$$;
select ok(app.on_sale(null, now(), 'Asia/Bangkok'), 'a dish without times is always sold');
select ok(pg_temp.sold('[1]', '06:00', '11:00', '2026-12-21 06:00'), 'from the start');
select ok(not pg_temp.sold('[1]', '06:00', '11:00', '2026-12-21 05:59'), 'not before');
select ok(not pg_temp.sold('[1]', '06:00', '11:00', '2026-12-21 11:00'), 'not from the end on');
select ok(not pg_temp.sold('[1]', '06:00', '11:00', '2026-12-22 07:00'), 'not on another day');
select ok(pg_temp.sold('[1]', '22:00', '02:00', '2026-12-21 23:30'), 'late: before midnight');
select ok(pg_temp.sold('[1]', '22:00', '02:00', '2026-12-22 01:30'), 'late: after midnight it is still Monday''s menu');
select ok(not pg_temp.sold('[1]', '22:00', '02:00', '2026-12-21 01:30'), 'late: not the night before');
select ok(pg_temp.sold('[7]', '22:00', '02:00', '2026-12-21 01:30'), 'late: Sunday into Monday');
select ok(pg_temp.sold('[1]', '00:00', '00:00', '2026-12-21 15:00'), 'the same start and end is the whole day');
select ok(not pg_temp.sold('[1]', '00:00', '00:00', '2026-12-22 00:00'), 'and only that day');

-- Who may set them.
select pg_temp.login('68000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{1}', '06:00', '11:00', array['68000000-0000-0000-0000-0000000000c1']::uuid[], '{}') $$,
  '42501', null, 'a cashier can''t');
reset role;
select pg_temp.login('68000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{1}', '06:00', '11:00', array['68000000-0000-0000-0000-0000000000c1']::uuid[], '{}') $$,
  '42501', null, 'nor another shop');
reset role;
select pg_temp.login('68000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{1}', '06:00', '11:00', '{}', '{}') $$,
  'P0001', null, 'it needs a category or a dish');
select throws_ok($$ select public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{8}', '06:00', '11:00', array['68000000-0000-0000-0000-0000000000c1']::uuid[], '{}') $$,
  '23514', null, 'and real days');
select throws_ok($$ select public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{1}', '06:00', '11:00', array['68000000-0000-0000-0000-0000000000c9']::uuid[], '{}') $$,
  '23503', null, 'and the shop''s own category');

-- Breakfast is over: a window that ended an hour ago (all days), whatever time the test runs.
insert into ids select 'over', public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'เช้า', '{1,2,3,4,5,6,7}',
  ((now() - interval '3 hours') at time zone 'Asia/Bangkok')::time, ((now() - interval '1 hour') at time zone 'Asia/Bangkok')::time,
  array['68000000-0000-0000-0000-0000000000c1']::uuid[], '{}');
select is((select count(*)::int from public.branch_menu where branch_id = '68000000-0000-0000-0000-0000000000b1' and sale_times is not null), 2, 'a category''s times are its dishes''');
insert into ids select 'day', public.save_menu_time('68000000-0000-0000-0000-0000000000a1', null, 'ทั้งวัน', '{1,2,3,4,5,6,7}', '00:00', '00:00',
  '{}', array['68000000-0000-0000-0000-0000000000d2']::uuid[]);
select is((select jsonb_array_length(sale_times) from public.branch_menu where menu_item_id = '68000000-0000-0000-0000-0000000000d2'), 1, 'a dish''s own times replace its category''s');
select is((select available from public.branch_menu where menu_item_id = '68000000-0000-0000-0000-0000000000d1'), true, 'the POS can still sell it');
reset role;

-- Customers.
create function pg_temp.items(variadic p_ids text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '68000000-0000-0000-0000-0000000000' || x, 'qty', 1)) from unnest(p_ids) x
$$;
select throws_like($$ select app.assert_on_sale('68000000-0000-0000-0000-0000000000b1', pg_temp.items('d1', 'd3'), now(), '15 minutes') $$,
  'ข้าวต้ม ไม่ได้ขายในเวลานี้%', 'a dish past its hours is refused by name');
select lives_ok($$ select app.assert_on_sale('68000000-0000-0000-0000-0000000000b1', pg_temp.items('d2', 'd3'), now()) $$, 'others go through');
select lives_ok($$ select app.assert_on_sale('68000000-0000-0000-0000-0000000000b1', pg_temp.items('d1'), now(), '70 minutes') $$, 'a guest who was still choosing gets the grace');
select ok(pg_get_functiondef('public.qr_place_order'::regproc) ~ 'assert_on_sale' and pg_get_functiondef('public.place_preorder'::regproc) ~ 'assert_on_sale\(b.id, p_items, p_at\)',
  'the table QR checks now, ordering ahead checks the time it is for');

insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values
  ('68000000-0000-0000-0000-0000000000e1', '68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000b1', 'A1', '68000000-0000-0000-0000-0000000000f1');
select is((select jsonb_agg(i ->> 'name' order by i ->> 'price') from jsonb_array_elements(public.qr_menu('68000000-0000-0000-0000-0000000000f1') -> 'items') i),
  '["ไข่กระทะ", "ผัดไทย"]'::jsonb, 'a table sees what is sold now');
select ok((select bool_and(i ? 'saleTimes') from jsonb_array_elements(public.preorder_menu('68000000-0000-0000-0000-0000000000b1') -> 'items') i), 'ordering ahead gets the times');

-- Editing and removing.
select pg_temp.login('68000000-0000-0000-0000-000000000001');
insert into ids select 'edited', public.save_menu_time('68000000-0000-0000-0000-0000000000a1', (select v from ids where k = 'over'), 'เช้า', '{1}', '06:00', '10:00',
  '{}', array['68000000-0000-0000-0000-0000000000d1']::uuid[]);
select is((select count(*)::int from public.menu_time_links where menu_time_id = (select v from ids where k = 'over')), 1, 'saving again replaces what it covers');
delete from public.menu_times;
select is((select count(*)::int from public.branch_menu where sale_times is not null), 0, 'removing the times sells everything all day');

-- Many dishes at once.
create function pg_temp.row(p_id text, p_more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', m.id, 'updatedAt', m.updated_at) || p_more from public.menu_items m where m.id = ('68000000-0000-0000-0000-0000000000' || p_id)::uuid
$$;
select is(public.bulk_edit_menu('68000000-0000-0000-0000-0000000000a1',
  jsonb_build_array(pg_temp.row('d1', '{"price": 65}'), pg_temp.row('d2', '{"price": 90, "takeawayPrice": null}'))), 2, 'prices of two dishes');
select results_eq($$ select price, takeaway_price from public.menu_items where tenant_id = '68000000-0000-0000-0000-0000000000a1' order by id $$,
  $$ values (65::numeric, null::numeric), (90, null), (90, null) $$, 'are what was sent');
select is(public.bulk_edit_menu('68000000-0000-0000-0000-0000000000a1', jsonb_build_array(pg_temp.row('d3')), '{"active": false, "categoryId": null, "stationKey": "bar"}'), 1, 'other fields too');
select results_eq($$ select active, category_id, station_key, price from public.menu_items where id = '68000000-0000-0000-0000-0000000000d3' $$,
  $$ values (false, null::uuid, 'bar', 90::numeric) $$, 'and the price is kept');
select throws_ok($$ select public.bulk_edit_menu('68000000-0000-0000-0000-0000000000a1',
  jsonb_build_array(pg_temp.row('d1', '{"price": 1}'), pg_temp.row('d2', '{"price": 1, "updatedAt": "2020-01-01T00:00:00Z"}'))) $$, 'PT409', null, 'a dish edited meanwhile stops it');
select is((select price from public.menu_items where id = '68000000-0000-0000-0000-0000000000d1'), 65::numeric, 'and nothing is saved');
select throws_ok($$ select public.bulk_edit_menu('68000000-0000-0000-0000-0000000000a1', jsonb_build_array(pg_temp.row('d1', '{"price": -1}'))) $$, '23514', null, 'no negative price');
insert into ids values ('d1', '68000000-0000-0000-0000-0000000000d1');
reset role;
select pg_temp.login('68000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.bulk_edit_menu('68000000-0000-0000-0000-0000000000a1', jsonb_build_array(pg_temp.row('d1', '{"price": 1}'))) $$, 'PT409', null, 'a cashier changes nothing');
reset role;
select ok(exists (select 1 from public.audit_log where table_name = 'menu_items' and row_id = '68000000-0000-0000-0000-0000000000d1' and (new_data ->> 'price')::numeric = 65), 'each price change is in the history');

select * from finish();
rollback;
