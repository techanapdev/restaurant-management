-- pgTAP: ordering QR per visit or per table sticker, first sticker order waiting for staff, branch settings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(91);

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
  ('61000000-0000-0000-0000-000000000001', 'owner@q61.test'),
  ('61000000-0000-0000-0000-000000000002', 'waiter@q61.test'),
  ('61000000-0000-0000-0000-000000000003', 'kitchen@q61.test'),
  ('61000000-0000-0000-0000-000000000004', 'waiter-b2@q61.test'),
  ('61000000-0000-0000-0000-000000000005', 'cashier@q61.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status)
values ('61000000-0000-0000-0000-00000000000a', 'ร้านคิวอาร์', 'q61', 'growth', '61000000-0000-0000-0000-000000000001', 'active');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('61000000-0000-0000-0000-0000000000b1', '61000000-0000-0000-0000-00000000000a', 'B1', 'B1', '{"keep": 1}'),
  ('61000000-0000-0000-0000-0000000000b2', '61000000-0000-0000-0000-00000000000a', 'B2', 'B2', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-000000000002', 'waiter',  '61000000-0000-0000-0000-0000000000b1'),
  ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-000000000003', 'kitchen', '61000000-0000-0000-0000-0000000000b1'),
  ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-000000000004', 'waiter',  '61000000-0000-0000-0000-0000000000b2'),
  ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-000000000005', 'cashier', '61000000-0000-0000-0000-0000000000b1');
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token)
select ('61000000-0000-0000-0000-0000000000d' || n)::uuid, '61000000-0000-0000-0000-00000000000a',
       '61000000-0000-0000-0000-0000000000b1', 'T' || n, ('61000000-0000-0000-0000-0000000000c' || n)::uuid
  from generate_series(1, 6) n;
insert into public.menu_items (id, tenant_id, name, price) values
  ('61000000-0000-0000-0000-0000000000e1', '61000000-0000-0000-0000-00000000000a', 'ข้าวผัด', 50),
  ('61000000-0000-0000-0000-0000000000e2', '61000000-0000-0000-0000-00000000000a', 'หมูสไลซ์', 60);
insert into public.modifier_groups (id, tenant_id, name, min_select, max_select)
values ('61000000-0000-0000-0000-0000000000f1', '61000000-0000-0000-0000-00000000000a', 'ขนาด', 1, 1);
insert into public.modifier_options (id, tenant_id, group_id, name, price_delta)
values ('61000000-0000-0000-0000-0000000000f2', '61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-0000000000f1', 'พิเศษ', 10);
insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id)
values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-0000000000e1', '61000000-0000-0000-0000-0000000000f1');
insert into public.buffet_packages (id, tenant_id, name, price_adult, price_child, rules)
values ('61000000-0000-0000-0000-0000000000a1', '61000000-0000-0000-0000-00000000000a', 'ชาบู', 299, 199,
        '{"round_minutes": 60, "max_items_per_round": 3}');
insert into public.buffet_package_items (tenant_id, package_id, menu_item_id)
values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-0000000000a1', '61000000-0000-0000-0000-0000000000e2');

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from ids where k = p $$;
create function pg_temp.sticker(n int) returns uuid language sql as $$ select ('61000000-0000-0000-0000-0000000000c' || n)::uuid $$;
/** The visit's own code (only the table owner can read it). */
create function pg_temp.keep_code(p_session text, p_as text) returns void language sql as $$
  insert into ids select p_as, app.session_qr_token(pg_temp.id(p_session)) $$;
create function pg_temp.seat(p_as text, variadic p_tables int[]) returns void language sql as $$
  insert into ids select p_as, public.open_table_session('61000000-0000-0000-0000-0000000000b1',
    array(select ('61000000-0000-0000-0000-0000000000d' || n)::uuid from unnest(p_tables) n), 4) $$;
/** Order one fried rice, special (60 baht). */
create function pg_temp.rice(p_token uuid, p_order uuid default gen_random_uuid()) returns jsonb language sql as $$
  select public.qr_place_order(p_token, p_order, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
    'menu_item_id', '61000000-0000-0000-0000-0000000000e1', 'qty', 1, 'note', 'ไม่เผ็ด', 'unit_price', 0.01,
    'modifiers', jsonb_build_array('61000000-0000-0000-0000-0000000000f2'))), 'ด่วน') $$;
create function pg_temp.conf(p jsonb) returns void language sql as $$
  update public.branches set settings = settings || jsonb_build_object('qr',
    '{"enabled": true, "mode": "table", "autoPrint": false, "confirmFirst": false}'::jsonb || p)
   where id = '61000000-0000-0000-0000-0000000000b1' $$;
create function pg_temp.menu(p_token uuid, p_key text) returns text language sql as $$ select public.qr_menu(p_token) ->> p_key $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Nothing changed: stickers as before
-- ---------------------------------------------------------------------------
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(1), 'notice'), 'not_open', 'before seating the page says the table is not open');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select pg_temp.seat('s1', 1);
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(1), 'orderingOpen'), 'true', 'a branch with no QR settings takes sticker orders');
select is(pg_temp.menu(pg_temp.sticker(1), 'firstOrderWaits'), 'false', 'and does not make them wait');
select is(pg_temp.rice(pg_temp.sticker(1)) ->> 'status', 'accepted', 'the order goes straight in');
reset role;
select is((select count(*)::int from public.orders where session_id = pg_temp.id('s1')), 1, 'to the kitchen');

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.set_branch_qr('61000000-0000-0000-0000-0000000000b1',
  '{"enabled":true,"mode":"session","autoPrint":false,"confirmFirst":false}') $$, 'PT403', null, 'a waiter cannot change the QR settings');
select pg_temp.login('61000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.set_branch_qr('61000000-0000-0000-0000-0000000000b1', '{}') $$, 'PT404', null, 'nor see another branch');
select pg_temp.login('61000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.set_branch_qr('61000000-0000-0000-0000-0000000000b1', '{"mode":"table"}') $$, 'P0001', null, 'all settings are needed');
select throws_ok($$ select public.set_branch_qr('61000000-0000-0000-0000-0000000000b1',
  '{"enabled":true,"mode":"both","autoPrint":false,"confirmFirst":false}') $$, 'P0001', null, 'an unknown kind is refused');
select throws_ok($$ update public.branches set settings = settings || '{"qr":{"enabled":"maybe"}}'
  where id = '61000000-0000-0000-0000-0000000000b1' $$, 'P0001', null, 'also when written with the branch');
select lives_ok($$ select public.set_branch_qr('61000000-0000-0000-0000-0000000000b1',
  '{"enabled":false,"mode":"table","autoPrint":false,"confirmFirst":true}') $$, 'the owner saves');
reset role;
select is((select settings -> 'keep' from public.branches where id = '61000000-0000-0000-0000-0000000000b1'), '1'::jsonb, 'other settings stay');
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(1), 'notice'), 'off', 'turned off: the page says so');
select throws_like($$ select pg_temp.rice(pg_temp.sticker(1)) $$, '%ปิดการสั่งผ่าน QR%', 'and orders are refused');
select ok(not has_function_privilege('anon', 'public.set_branch_qr(uuid,jsonb)', 'execute')
      and not has_function_privilege('anon', 'public.decide_qr_order(uuid,boolean,text)', 'execute')
      and not has_function_privilege('anon', 'public.session_qr(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.rotate_session_qr(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.print_session_qr(uuid)', 'execute'), 'customers cannot call the staff functions');

-- ---------------------------------------------------------------------------
-- Sticker, first order waits
-- ---------------------------------------------------------------------------
reset role;
select pg_temp.conf('{"confirmFirst": true}');
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(1), 'firstOrderWaits'), 'false', 'a visit that already ordered by QR does not wait');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select pg_temp.seat('s2', 2);
reset role;
insert into public.print_bridges (tenant_id, branch_id, name, token_hash)
values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-0000000000b1', 'x', repeat('6', 64));
insert into public.kitchen_stations (tenant_id, branch_id, key, name, output, printer)
values ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-0000000000b1', 'q61', 'ครัว', 'printer',
        '{"kind":"escpos-network","host":"192.168.1.9","port":9100,"width":80}')
on conflict do nothing;
insert into ids values ('o1', '61000000-0000-0000-0000-000000000101'), ('o2', '61000000-0000-0000-0000-000000000102');

select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(2), 'firstOrderWaits'), 'true', 'the page knows the first order waits');
select is(pg_temp.rice(pg_temp.sticker(2), pg_temp.id('o1')), jsonb_build_object('orderId', pg_temp.id('o1'), 'inserted', true, 'status', 'waiting'),
  'the first order waits');
select is(pg_temp.rice(pg_temp.sticker(2), pg_temp.id('o1')) ->> 'inserted', 'false', 'sending it again changes nothing');
select throws_ok($$ select pg_temp.rice(pg_temp.sticker(1), pg_temp.id('o1')) $$, '23505', null, 'another table cannot reuse its id');
select is((select jsonb_agg(l - 'id' - 'orderedAt') from jsonb_array_elements(public.qr_session_orders(pg_temp.sticker(2))) l),
  '[{"name":"ข้าวผัด · พิเศษ","qty":1,"unitPrice":60.00,"buffetIncluded":false,"status":"waiting","reason":null}]'::jsonb,
  'the customer sees it waiting, priced from the menu');
select throws_ok($$ select * from public.qr_order_requests $$, '42501', null, 'customers cannot read waiting orders');
select throws_ok($$ select * from public.session_qr_codes $$, '42501', null, 'nor any code');
select throws_like($$ select public.qr_place_order(pg_temp.sticker(2), gen_random_uuid(), jsonb_build_array(jsonb_build_object(
  'id', gen_random_uuid(), 'menu_item_id', '61000000-0000-0000-0000-0000000000e1', 'qty', 1))) $$, '%เลือก%', 'missing choices are refused before waiting');
reset role;
select is((select count(*)::int from public.orders where session_id = pg_temp.id('s2')), 0, 'no order exists yet');
select is((select count(*)::int from public.print_jobs where branch_id = '61000000-0000-0000-0000-0000000000b1'), 0, 'nothing is printed');
select is((select count(*)::int from app.unbilled_items(pg_temp.id('s2'))), 0, 'nothing is on the bill');

select pg_temp.login('61000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.qr_order_requests), 0, 'the kitchen does not see it');
select throws_ok($$ select public.decide_qr_order(pg_temp.id('o1'), true) $$, 'PT404', null, 'nor accept it');
select pg_temp.login('61000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.decide_qr_order(pg_temp.id('o1'), true) $$, 'PT404', null, 'nor staff of another branch');
select is((select count(*)::int from public.qr_order_requests), 0, 'who do not see it either');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.qr_order_requests where status = 'waiting'), 1, 'the waiter sees one waiting');
select throws_ok($$ update public.qr_order_requests set status = 'accepted' $$, '42501', null, 'and decides only through the function');
select is(public.decide_qr_order(pg_temp.id('o1'), true), 'accepted', 'accepts it');
select is(public.decide_qr_order(pg_temp.id('o1'), true), 'accepted', 'a second tap is harmless');
select throws_ok($$ select public.decide_qr_order(pg_temp.id('o1'), false) $$, 'PT409', null, 'but it cannot be refused afterwards');
reset role;
select is((select array_agg((o.id, o.channel, i.name, i.unit_price, i.note, o.note)::text) from public.orders o join public.order_items i on i.order_id = o.id
            where o.session_id = pg_temp.id('s2')),
  array['(61000000-0000-0000-0000-000000000101,qr,"ข้าวผัด · พิเศษ",60.00,ไม่เผ็ด,ด่วน)'], 'it is now one normal QR order');
select cmp_ok((select count(*)::int from public.print_jobs where order_id = pg_temp.id('o1') and kind = 'kitchen'), '>', 0, 'printed in the kitchen');
select is((select decided_by from public.qr_order_requests where id = pg_temp.id('o1')), '61000000-0000-0000-0000-000000000002'::uuid, 'with who accepted it');
select pg_temp.anon();
select is(pg_temp.rice(pg_temp.sticker(2), pg_temp.id('o1')) ->> 'inserted', 'false', 'a late resend still changes nothing');
select is(pg_temp.rice(pg_temp.sticker(2)) ->> 'status', 'accepted', 'later orders of the visit go straight in');

-- Refused, then the next one waits again
reset role;
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select pg_temp.seat('s3', 3);
select pg_temp.anon();
select pg_temp.rice(pg_temp.sticker(3), pg_temp.id('o2'));
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select is(public.decide_qr_order(pg_temp.id('o2'), false, ' ไม่ใช่ลูกค้าโต๊ะนี้ '), 'refused', 'staff refuse with a reason');
select pg_temp.anon();
select is((public.qr_session_orders(pg_temp.sticker(3)) -> 0) ->> 'reason', 'ไม่ใช่ลูกค้าโต๊ะนี้', 'the customer sees why');
select is(pg_temp.rice(pg_temp.sticker(3), pg_temp.id('o2')) ->> 'status', 'refused', 'sending it again does not bring it back');
select is(pg_temp.rice(pg_temp.sticker(3), '61000000-0000-0000-0000-000000000103') ->> 'status', 'waiting', 'the next order waits again');
select lives_ok($$ select pg_temp.rice(pg_temp.sticker(3)) from generate_series(1, 8) $$, 'more can wait');
select throws_like($$ select pg_temp.rice(pg_temp.sticker(3)) $$, '%ถี่เกินไป%', 'but waiting and refused orders count towards the limit');

-- The table closes, and opens for other guests
select pg_temp.login('61000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.close_table_session(pg_temp.id('s3')) $$, 'a table can close with orders nobody confirmed');
select throws_ok($$ select public.decide_qr_order('61000000-0000-0000-0000-000000000103', true) $$, 'PT409', null, 'which then cannot be accepted');
select pg_temp.seat('s3b', 3);
reset role;
select is((select count(*)::int from public.qr_order_requests where session_id = pg_temp.id('s3') and status = 'expired'), 9, 'they are ended');
select pg_temp.anon();
select is(public.qr_session_orders(pg_temp.sticker(3)), '[]'::jsonb, 'and the next guests see none of them');

-- Checking out
select pg_temp.rice(pg_temp.sticker(3), '61000000-0000-0000-0000-000000000104');
select pg_temp.login('61000000-0000-0000-0000-000000000005');
select public.prepare_session_bill(pg_temp.id('s3b'));
select throws_like($$ select public.decide_qr_order('61000000-0000-0000-0000-000000000104', true) $$, '%เช็กบิล%', 'no order joins a bill being paid');
select public.reopen_session(pg_temp.id('s3b'));
select is(public.decide_qr_order('61000000-0000-0000-0000-000000000104', true), 'accepted', 'after going back to ordering it can');

-- Merge and split
select pg_temp.seat('m1', 4);
select pg_temp.seat('m2', 5, 6);
select pg_temp.anon();
select pg_temp.rice(pg_temp.sticker(5), '61000000-0000-0000-0000-000000000105');
select pg_temp.rice(pg_temp.sticker(6), '61000000-0000-0000-0000-000000000106');
reset role;
select pg_temp.keep_code('m1', 'c-m1'), pg_temp.keep_code('m2', 'c-m2');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
insert into ids select 'm3', public.split_table_session(pg_temp.id('m2'), array['61000000-0000-0000-0000-0000000000d6']::uuid[], 1, 0);
reset role;
select pg_temp.keep_code('m3', 'c-m3');
select is((select array_agg(session_id order by id) from public.qr_order_requests where id in ('61000000-0000-0000-0000-000000000105', '61000000-0000-0000-0000-000000000106')),
  array[pg_temp.id('m2'), pg_temp.id('m3')], 'split: a waiting order goes with the table it was sent from');
select isnt(pg_temp.id('c-m3'), pg_temp.id('c-m2'), 'split: the new party has its own code');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select public.merge_table_sessions(pg_temp.id('m1'), pg_temp.id('m2'));
select is((select (session_id, status)::text from public.qr_order_requests where id = '61000000-0000-0000-0000-000000000105'),
  (select (pg_temp.id('m1'), 'waiting')::text), 'merge: a waiting order moves to the joined party');
select is(public.decide_qr_order('61000000-0000-0000-0000-000000000105', true), 'accepted', 'and can be accepted there');

-- Buffet round
reset role;
update public.table_sessions set status = 'closed' where id = pg_temp.id('m3');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
insert into ids select 'b1', public.open_table_session('61000000-0000-0000-0000-0000000000b1', array['61000000-0000-0000-0000-0000000000d6']::uuid[], 2, 0,
  '61000000-0000-0000-0000-0000000000a1');
create function pg_temp.pork(n int, p_order uuid) returns jsonb language sql as $$
  select public.qr_place_order(pg_temp.sticker(6), p_order, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
    'menu_item_id', '61000000-0000-0000-0000-0000000000e2', 'qty', n))) $$;
grant execute on function pg_temp.pork(int, uuid) to anon;
select pg_temp.anon();
select is(pg_temp.pork(2, '61000000-0000-0000-0000-000000000107') ->> 'status', 'waiting', 'a buffet order waits too');
select is(public.qr_menu(pg_temp.sticker(6)) #>> '{session,buffet,round,remaining}', '1', 'and already counts in the round');
select throws_like($$ select pg_temp.pork(2, gen_random_uuid()) $$, '%รอบนี้เหลือ 1 จาน%', 'so the limit holds while waiting');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select public.decide_qr_order('61000000-0000-0000-0000-000000000107', true);
select pg_temp.anon();
select is(public.qr_menu(pg_temp.sticker(6)) #>> '{session,buffet,round,remaining}', '1', 'accepting does not count it twice');
reset role;
select is((select (buffet_included, unit_price)::text from public.order_items where order_id = '61000000-0000-0000-0000-000000000107'), '(t,0.00)', 'included in the buffet');

-- ---------------------------------------------------------------------------
-- A code for each visit
-- ---------------------------------------------------------------------------
select pg_temp.conf('{"mode": "session", "confirmFirst": true}');
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.sticker(1), 'notice'), 'visit_only', 'the sticker now shows the menu only');
select throws_like($$ select pg_temp.rice(pg_temp.sticker(1)) $$, '%ขอ QR จากพนักงาน%', 'and says what to do when ordering');
select is(public.qr_session_orders(pg_temp.sticker(1)), '[]'::jsonb, 'without showing what the party ordered');
select is(public.qr_menu(pg_temp.sticker(1)) -> 'session', 'null'::jsonb, 'or who sits there');
select is(public.qr_promo(pg_temp.sticker(1)) ->> 'available', 'false', 'or taking a code');
select throws_ok($$ select public.qr_set_promo_code(pg_temp.sticker(1), 'ABCD') $$, 'P0001', null, 'or trying one');
select is(pg_temp.menu(pg_temp.id('c-m1'), 'notice'), null, 'the visit''s code orders');
select is(pg_temp.menu(pg_temp.id('c-m2'), 'table'), 'T4+T5', 'the code of the party that joined opens the joined table');
select is(pg_temp.rice(pg_temp.id('c-m2')) ->> 'status', 'accepted', 'and orders there');

select pg_temp.login('61000000-0000-0000-0000-000000000005');
select public.prepare_session_bill(pg_temp.id('s3b'));
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.print_session_qr(pg_temp.id('m1')) $$, 'P0001', null, 'no receipt printer: printing says so');
select is(public.session_qr(pg_temp.id('m1')) - 'token', '{"enabled":true,"mode":"session","canPrint":false}'::jsonb, 'the floor plan knows it cannot print');
select pg_temp.login('61000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.session_qr(pg_temp.id('m1')) $$, 'PT404', null, 'another branch cannot get the code');
select throws_ok($$ select public.rotate_session_qr(pg_temp.id('m1')) $$, 'PT404', null, 'or replace it');
select pg_temp.login('61000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.session_qr(pg_temp.id('m1')) $$, 'PT404', null, 'nor the kitchen');

-- Move, new code, close
reset role;
update public.table_sessions set status = 'closed' where id = pg_temp.id('b1');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select public.move_session_table(pg_temp.id('s2'), '61000000-0000-0000-0000-0000000000d2', '61000000-0000-0000-0000-0000000000d6');
reset role;
select pg_temp.keep_code('s2', 'c-s2');
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.id('c-s2'), 'table'), 'T6', 'move: the same code follows the party');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
insert into ids select 'c-new', public.rotate_session_qr(pg_temp.id('m1'));
select is((public.session_qr(pg_temp.id('m1')) ->> 'token')::uuid, pg_temp.id('c-new'), 'a new code is the one shown');
select pg_temp.anon();
select throws_ok($$ select public.qr_menu(pg_temp.id('c-m1')) $$, 'PT404', null, 'every earlier code of the visit is dead');
select throws_ok($$ select public.qr_menu(pg_temp.id('c-m2')) $$, 'PT404', null, 'the joined party''s too');
reset role;
update public.table_sessions set status = 'closed' where id = pg_temp.id('m1');
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.id('c-new'), 'notice'), 'ended', 'closed: the code says so');
select throws_like($$ select pg_temp.rice(pg_temp.id('c-new')) $$, '%ปิดแล้ว%', 'and cannot order');
select is(public.qr_session_orders(pg_temp.id('c-new')), '[]'::jsonb, 'or read what was ordered');
reset role;
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select pg_temp.seat('n4', 4);
select pg_temp.anon();
select is(pg_temp.menu(pg_temp.id('c-new'), 'notice'), 'ended', 'also when other guests sit at the table');

-- Printing
reset role;
update public.branches set receipt_printer = '{"kind":"escpos-network","host":"192.168.1.8","port":9100,"width":58}'
 where id = '61000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.print_jobs where kind = 'table_qr' and branch_id = '61000000-0000-0000-0000-0000000000b1'), 0, 'nothing printed by itself so far');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.print_session_qr(pg_temp.id('n4')) $$, 'staff print the code');
reset role;
select is((select (payload ->> 'path', payload ->> 'label', payload ->> 'shop', target ->> 'host', target ->> 'key')::text from public.print_jobs
            where kind = 'table_qr' and branch_id = '61000000-0000-0000-0000-0000000000b1'),
  (select ('/q/' || app.session_qr_token(pg_temp.id('n4')), 'T4', 'ร้านคิวอาร์', '192.168.1.8', 'receipt')::text), 'on the receipt printer');
select pg_temp.conf('{"mode": "session", "autoPrint": true}');
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select pg_temp.seat('n5', 5);
reset role;
select is((select array_agg(payload ->> 'label' order by created_at, id) from public.print_jobs where kind = 'table_qr' and payload ->> 'label' = 'T5'
             and branch_id = '61000000-0000-0000-0000-0000000000b1'), array['T5'], 'automatic: opening a table prints its code once');
update public.branches set receipt_printer = null where id = '61000000-0000-0000-0000-0000000000b1';
select pg_temp.login('61000000-0000-0000-0000-000000000002');
select lives_ok($$ select pg_temp.seat('n2', 2) $$, 'without a printer the table still opens');

-- Customer view for owners
select pg_temp.login('61000000-0000-0000-0000-000000000001');
select is(public.customer_view_table('61000000-0000-0000-0000-0000000000b1', '61000000-0000-0000-0000-0000000000d2', 'menu') ->> 'orderingOpen', 'true',
  'customer view shows what the visit''s code shows');
select is(public.customer_view_table('61000000-0000-0000-0000-0000000000b1', '61000000-0000-0000-0000-0000000000d3', 'menu') ->> 'notice', 'billing',
  'a table being paid says so');

select * from finish();
rollback;
