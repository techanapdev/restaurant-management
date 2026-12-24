-- pgTAP: ordering ahead from the shop's link: times, prices, limits, taking an order into the kitchen, the customer's link, and who may see it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

create function pg_temp.login(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '65000000-0000-0000-0000-0000000000' || p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.customer() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
end $$;
insert into auth.users (id, email) select ('65000000-0000-0000-0000-0000000000' || n)::uuid, n || '@q65.test' from unnest(array['01','02','03','04','05']) n;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('65000000-0000-0000-0000-00000000000a', 'ร้านล่วงหน้า', 'q65', 'growth', '65000000-0000-0000-0000-000000000001', 'active'),
  ('65000000-0000-0000-0000-00000000000b', 'ร้านอื่น', 'q65b', 'growth', '65000000-0000-0000-0000-000000000005', 'active');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('65000000-0000-0000-0000-0000000000b1', '65000000-0000-0000-0000-00000000000a', 'B1', 'B1', '{"billing":{"vatMode":"exclusive","vatRate":0.07,"serviceChargeRate":0}}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('65000000-0000-0000-0000-00000000000a', '65000000-0000-0000-0000-000000000002', 'branch_manager', '65000000-0000-0000-0000-0000000000b1'),
  ('65000000-0000-0000-0000-00000000000a', '65000000-0000-0000-0000-000000000003', 'cashier', '65000000-0000-0000-0000-0000000000b1'),
  ('65000000-0000-0000-0000-00000000000a', '65000000-0000-0000-0000-000000000004', 'kitchen', '65000000-0000-0000-0000-0000000000b1');
insert into public.menu_items (id, tenant_id, name, price, takeaway_price, delivery_price) values
  ('65000000-0000-0000-0000-0000000000e1', '65000000-0000-0000-0000-00000000000a', 'ข้าวผัด', 100, 90, 120),
  ('65000000-0000-0000-0000-0000000000e2', '65000000-0000-0000-0000-00000000000a', 'ชา', 50, null, null);

create function pg_temp.settings(p jsonb default '{}') returns jsonb language sql as $$
  select '{"pickup":true,"delivery":true,"openTime":"00:00","lastTime":"23:45","days":[1,2,3,4,5,6,7],"slotMinutes":15,"leadMinutes":30,"maxDaysAhead":1,
           "maxPerSlot":null,"deliveryFee":40,"deliveryMin":200,"deliveryArea":"ไม่เกิน 5 กม.","note":null}'::jsonb || p $$;
create function pg_temp.items(p text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '65000000-0000-0000-0000-0000000000' || split_part(x, ':', 1), 'qty', split_part(x, ':', 2)::int, 'modifiers', '[]'::jsonb))
    from unnest(string_to_array(p, ' ')) x $$;
create function pg_temp.slot(n int) returns timestamptz language sql security definer as $$
  select x from app.preorder_slots('65000000-0000-0000-0000-0000000000b1') x order by x offset n limit 1 $$;
/** Orders ahead as the public page does; p_n numbers the order. */
create function pg_temp.place(p_n text, p_mode text, p_slot int, p_items text, p_phone text default '0811111111', p_address text default '99 ถนนตัวอย่าง แขวงทดสอบ') returns jsonb
language sql as $$
  select public.place_preorder('65000000-0000-0000-0000-0000000000b1', ('65000000-0000-0000-0001-0000000000' || p_n)::uuid, p_mode, pg_temp.slot(p_slot),
                               pg_temp.items(p_items), 'คุณเอ', p_phone, 'v1', p_address, 'ไม่ใส่ช้อน') $$;
create function pg_temp.po(p_n text) returns public.preorders language sql security definer as $$ select * from public.preorders where id = ('65000000-0000-0000-0001-0000000000' || p_n)::uuid $$;
create function pg_temp.link(p_n text) returns uuid language sql security definer as $$ select token from public.preorder_links where preorder_id = ('65000000-0000-0000-0001-0000000000' || p_n)::uuid $$;
create function pg_temp.dish(p_n text, p_status text) returns void language sql security definer as $$
  update public.order_items set status = p_status::public.order_item_status where order_id = ('65000000-0000-0000-0001-0000000000' || p_n)::uuid and menu_item_id is not null $$;

-- Settings
select pg_temp.customer();
select is(public.preorder_menu('65000000-0000-0000-0000-0000000000b1') ->> 'pickup', 'false', 'off until the shop turns it on');
select is(public.preorder_menu('65000000-0000-0000-0000-0000000000b1') -> 'slots', '[]'::jsonb, 'and no times are offered');
select throws_ok($$ select pg_temp.place('01', 'pickup', 0, 'e1:1') $$, 'P0001', 'ร้านยังไม่เปิดรับสั่งล่วงหน้า', 'nothing can be ordered');
select pg_temp.login('03');
select throws_ok($$ select public.save_preorder_settings('65000000-0000-0000-0000-0000000000b1', pg_temp.settings()) $$, 'PT403', null, 'a cashier does not change the rules');
select pg_temp.login('05');
select throws_ok($$ select public.save_preorder_settings('65000000-0000-0000-0000-0000000000b1', pg_temp.settings()) $$, 'PT404', null, 'nor another shop');
select pg_temp.login('02');
select throws_ok($$ select public.save_preorder_settings('65000000-0000-0000-0000-0000000000b1', pg_temp.settings('{"leadMinutes":0}')) $$, 'P0001', null, 'out of range is refused');
select throws_ok($$ select public.save_preorder_settings('65000000-0000-0000-0000-0000000000b1', pg_temp.settings('{"pickup":null}')) $$, 'P0001', null, 'incomplete is refused');
select lives_ok($$ select public.save_preorder_settings('65000000-0000-0000-0000-0000000000b1', pg_temp.settings()) $$, 'the manager opens it');

-- Times
reset role;
select ok(pg_temp.slot(0) between now() + interval '30 minutes' and now() + interval '45 minutes', 'the first time leaves the shop its lead time');
select is(extract(minute from pg_temp.slot(1))::int % 15, 0, 'times follow the step');
select ok((select max(x) from app.preorder_slots('65000000-0000-0000-0000-0000000000b1') x) < now() + interval '48 hours', 'no further than the days allowed');
update public.preorder_settings set days = array[(extract(isodow from (now() at time zone 'Asia/Bangkok') + interval '3 days'))::int] where branch_id = '65000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from app.preorder_slots('65000000-0000-0000-0000-0000000000b1')), 0, 'closed days have no times');
update public.preorder_settings set days = '{1,2,3,4,5,6,7}' where branch_id = '65000000-0000-0000-0000-0000000000b1';

-- Ordering
select pg_temp.customer();
select ok((pg_temp.place('01', 'pickup', 0, 'e1:2 e2:1') ->> 'token')::uuid = pg_temp.link('01'), 'an order gives its private link');
select is((pg_temp.po('01')).total, 246.10::numeric, 'takeaway prices, with the branch''s VAT: (2 x 90 + 50) + 7%');
select is(pg_temp.place('01', 'pickup', 0, 'e1:9') ->> 'token', pg_temp.link('01')::text, 'sent twice: the same link');
select is((pg_temp.po('01')).total, 246.10::numeric, 'and nothing changes');
select throws_ok($$ select pg_temp.place('01', 'pickup', 0, 'e1:1', '0822222222') $$, '23505', null, 'someone else cannot reuse the id');
select throws_ok($$ select pg_temp.place('02', 'delivery', 0, 'e1:1') $$, 'P0001', 'สั่งจัดส่งขั้นต่ำ 200 บาท', 'deliveries have a minimum');
select throws_ok($$ select pg_temp.place('02', 'delivery', 0, 'e1:2', '0811111111', 'ใกล้ ๆ') $$, 'P0001', 'กรุณาใส่ที่อยู่จัดส่งให้ครบ', 'and need an address');
select throws_ok($$ select pg_temp.place('02', 'eat', 0, 'e1:2') $$, 'P0001', null, 'only the two ways');
select throws_ok($$ select pg_temp.place('02', 'pickup', 0, 'e1:21') $$, 'P0001', null, 'at most 20 of a dish');
select throws_ok($$ select pg_temp.place('02', 'pickup', 0, 'e1:1', '12') $$, 'P0001', 'เบอร์โทรไม่ถูกต้อง', 'a real phone number');
select throws_ok($$ select public.place_preorder('65000000-0000-0000-0000-0000000000b1', gen_random_uuid(), 'pickup', now() + interval '1 hour 1 second', pg_temp.items('e1:1'), 'เอ', '0811111111', 'v1') $$, 'PT409', null, 'only times on offer');
select throws_ok($$ select public.place_preorder('65000000-0000-0000-0000-0000000000b1', gen_random_uuid(), 'pickup', pg_temp.slot(0), pg_temp.items('e1:1'), 'เอ', '0811111111', null) $$, 'P0001', null, 'the privacy notice first');
select lives_ok($$ select pg_temp.place('02', 'delivery', 20, 'e1:2') $$, 'a delivery for later');
select is((pg_temp.po('02')).total, 299.60::numeric, 'delivery prices and the fee: (2 x 120 + 40) + 7%');
select lives_ok($$ select pg_temp.place('03', 'pickup', 20, 'e2:1') $$, 'a third order');
select throws_ok($$ select pg_temp.place('04', 'pickup', 0, 'e2:1') $$, 'PT409', null, 'a phone has at most three unanswered or upcoming');
reset role;
update public.preorder_settings set max_per_slot = 1 where branch_id = '65000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from app.preorder_slots('65000000-0000-0000-0000-0000000000b1') x where x = (pg_temp.po('01')).wanted_at), 0, 'a full time is no longer offered');
update public.preorder_settings set max_per_slot = null where branch_id = '65000000-0000-0000-0000-0000000000b1';

-- Who sees them
select pg_temp.login('03');
select is(jsonb_array_length(public.branch_preorders('65000000-0000-0000-0000-0000000000b1')), 3, 'counter staff see all three');
select is((select count(*)::int from public.preorders), 3, 'and follow changes');
select throws_ok($$ select * from public.preorder_links $$, '42501', null, 'but not the customers'' links');
select throws_ok($$ update public.preorders set status = 'refused' $$, '42501', null, 'and change them only through the function');
select throws_ok($$ select public.preorder_menu('65000000-0000-0000-0000-0000000000b1') $$, '42501', null, 'the public functions are the server''s');
select pg_temp.login('04');
select is((select count(*)::int from public.preorders), 0, 'the kitchen does not see names and phones');
select pg_temp.login('05');
select throws_ok($$ select public.decide_preorder('65000000-0000-0000-0001-000000000001', 'accept') $$, 'PT404', null, 'another shop finds nothing');

-- Taking them
select pg_temp.login('03');
select is(public.decide_preorder('65000000-0000-0000-0001-000000000001', 'accept'), 'kitchen', 'wanted soon: straight to the kitchen');
select is(public.decide_preorder('65000000-0000-0000-0001-000000000001', 'accept'), 'kitchen', 'a second tap changes nothing');
select is((select count(*)::int from public.orders where id = '65000000-0000-0000-0001-000000000001' and channel = 'takeaway' and session_id = id), 1, 'one takeaway order');
select is(public.decide_preorder('65000000-0000-0000-0001-000000000002', 'accept'), 'accepted', 'wanted later: kept for its time');
select is((select count(*)::int from public.orders where id = '65000000-0000-0000-0001-000000000002'), 0, 'the kitchen has nothing yet');
reset role;
update public.menu_items set delivery_price = 200 where id = '65000000-0000-0000-0000-0000000000e1';
select pg_temp.login('03');
select is(public.decide_preorder('65000000-0000-0000-0001-000000000002', 'kitchen'), 'kitchen', 'then to the kitchen');
select set_config('q65.bill', public.prepare_session_bill('65000000-0000-0000-0001-000000000002')::text, true);
select is((select total from public.bills where id = current_setting('q65.bill')::uuid), 299.60::numeric, 'the bill is what the customer was shown, fee included');
select is(public.decide_preorder('65000000-0000-0000-0001-000000000003', 'refuse', 'วันนี้ของหมด'), 'refused', 'refused with a reason');
select throws_ok($$ select public.decide_preorder('65000000-0000-0000-0001-000000000003', 'accept') $$, 'PT409', null, 'and that stands');

-- The customer's link
select pg_temp.customer();
select is(public.preorder_by_token(pg_temp.link('03')) ->> 'reason', 'วันนี้ของหมด', 'the customer reads why');
select is(public.preorder_by_token(pg_temp.link('01')) ->> 'state', 'kitchen', 'and that the kitchen has it');
select throws_ok(format('select public.cancel_preorder_by_token(%L)', pg_temp.link('01')), 'P0001', null, 'too late to cancel then');
select pg_temp.dish('01', 'preparing'), pg_temp.dish('01', 'ready');
select is(public.preorder_by_token(pg_temp.link('01')) ->> 'state', 'ready', 'ready to collect');
select pg_temp.dish('01', 'served');
select is(public.preorder_by_token(pg_temp.link('01')) ->> 'state', 'done', 'collected');
select lives_ok($$ select pg_temp.place('05', 'pickup', 3, 'e2:1', '0833333333') $$, 'someone else orders');
select is(public.cancel_preorder_by_token(pg_temp.link('05')) ->> 'state', 'cancelled', 'and cancels in time');

-- Time passes
reset role;
update public.preorders set wanted_at = now() - interval '31 minutes', status = 'waiting' where id = '65000000-0000-0000-0001-000000000005';
select pg_temp.login('03');
select throws_ok($$ select public.decide_preorder('65000000-0000-0000-0001-000000000005', 'accept') $$, 'PT409', 'ออร์เดอร์นี้เลยเวลาแล้ว', 'an unanswered order lapses');
reset role;
update public.preorders set wanted_at = now() - interval '91 days' where id = '65000000-0000-0000-0001-000000000005';
select ok(public.purge_preorders() >= 1 and (pg_temp.po('05')).phone is null and (pg_temp.po('01')).phone is not null, 'names, phones and addresses go after 90 days');

select * from finish();
rollback;
