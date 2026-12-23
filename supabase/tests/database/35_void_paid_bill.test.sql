-- pgTAP: cancelling a paid bill gives back the coupon, the points and the
-- referral, and takes the refund off the drawer and the day's totals.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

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
grant execute on function pg_temp.login(uuid), pg_temp.logout() to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000350a0', 'owner35@shop.test'),
  ('00000000-0000-0000-0000-0000000350a1', 'manager35@shop.test'),
  ('00000000-0000-0000-0000-0000000350c0', 'cashier35@shop.test'),
  ('00000000-0000-0000-0000-0000000350a2', 'other35@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000350f0', 'ร้านทดสอบ 35', 'shop-thirtyfive', 'growth', '00000000-0000-0000-0000-0000000350a0'),
  ('00000000-0000-0000-0000-0000000350f1', 'ร้านอื่น 35', 'other-thirtyfive', 'growth', '00000000-0000-0000-0000-0000000350a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000350b0', '00000000-0000-0000-0000-0000000350f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000350f0', '00000000-0000-0000-0000-0000000350a1', 'branch_manager', '00000000-0000-0000-0000-0000000350b0'),
  ('00000000-0000-0000-0000-0000000350f0', '00000000-0000-0000-0000-0000000350c0', 'cashier', '00000000-0000-0000-0000-0000000350b0');
insert into public.menu_items (id, tenant_id, name, price) values ('00000000-0000-0000-0000-0000000350e1', '00000000-0000-0000-0000-0000000350f0', 'ข้าวมันไก่', 100);

-- A takeaway bill of 2 x 100 = 200 baht.
create function pg_temp.bill() returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000350f0', 'branch_id', '00000000-0000-0000-0000-0000000350b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000350e1', 'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(o);
end $$;
create function pg_temp.pay(p_bill uuid, p_method public.payment_method default 'cash') returns void language plpgsql as $$
begin
  perform public.record_payment(gen_random_uuid(), p_bill, p_method, (select total from public.bills where id = p_bill));
end $$;
grant execute on function pg_temp.bill(), pg_temp.pay(uuid, public.payment_method) to authenticated;
create temp table v (k text primary key, id uuid, code text);
grant all on v to authenticated, anon, service_role;

select pg_temp.login('00000000-0000-0000-0000-0000000350a0');
insert into public.loyalty_programs (tenant_id, enabled, baht_per_point, point_value, min_redeem) values ('00000000-0000-0000-0000-0000000350f0', true, 10, 1, 1);
insert into public.promotions (id, tenant_id, name, audience, kind, value, members_only) values
  ('00000000-0000-0000-0000-000000035001', '00000000-0000-0000-0000-0000000350f0', 'คูปอง 50', 'coupon', 'amount', 50, false),
  ('00000000-0000-0000-0000-000000035002', '00000000-0000-0000-0000-0000000350f0', 'เพื่อนใหม่ลด 30', 'referral_friend', 'amount', 30, true),
  ('00000000-0000-0000-0000-000000035003', '00000000-0000-0000-0000-0000000350f0', 'ขอบคุณที่ชวน', 'referral_reward', 'amount', 40, true);
insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id) values ('00000000-0000-0000-0000-0000000350f0', true, '00000000-0000-0000-0000-000000035002', '00000000-0000-0000-0000-000000035003');
insert into v (k, code) select 'coupon', code from unnest(public.issue_coupons('00000000-0000-0000-0000-000000035001', 1)) code;
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Who may cancel, and when
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select lives_ok($$ select public.open_cash_drawer('00000000-0000-0000-0000-0000000350b0', 500) $$, 'the drawer opens with 500 baht');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
insert into v (k, id) values ('a', pg_temp.bill());
insert into v (k, id) select 'mem', (public.member_by_phone('00000000-0000-0000-0000-0000000350f0', '0811110035', 'สมาชิก', 'v1') ->> 'id')::uuid;
select public.set_bill_member((select id from v where k = 'a'), (select id from v where k = 'mem'));
select public.apply_promo_code((select id from v where k = 'a'), (select code from v where k = 'coupon'));
select throws_ok($$ select public.void_bill((select id from v where k = 'a'), 'ผิดโต๊ะ') $$, 'PT403', null, 'a cashier cannot cancel a bill');
select pg_temp.pay((select id from v where k = 'a'));
select throws_ok($$ select public.void_bill((select id from v where k = 'a'), 'ผิดโต๊ะ') $$, 'PT403', null, 'nor a paid one');
select pg_temp.logout();
select is((select points from public.customers where id = (select id from v where k = 'mem')), 15, 'the member earned 15 points on 150 baht');

select pg_temp.login('00000000-0000-0000-0000-0000000350a2');
select throws_ok($$ select public.void_bill((select id from v where k = 'a'), 'x') $$, 'PT404', null, 'another shop does not even see the bill');
select throws_ok($$ select public.branch_day_bills('00000000-0000-0000-0000-0000000350b0') $$, 'PT404', null, 'nor the day''s bills');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select throws_ok($$ select public.void_bill((select id from v where k = 'a'), '  ') $$, 'P0001', 'ระบุเหตุผลที่ยกเลิกบิล', 'a reason is required');
select throws_ok($$ select public.void_bill((select id from v where k = 'a'), 'x', 'card') $$, 'P0001', null, 'refunds go the way they came or in cash');
select throws_ok($$ update public.bills set status = 'voided' where id = (select id from v where k = 'a') $$, '42501', null, 'nobody cancels by writing the table');
select lives_ok($$ select public.void_bill((select id from v where k = 'a'), 'ลูกค้าสั่งผิด') $$, 'the manager cancels it');
select is((select (b ->> 'status', b ->> 'voidReason')::text from jsonb_array_elements(public.branch_day_bills('00000000-0000-0000-0000-0000000350b0')) b),
  '(voided,ลูกค้าสั่งผิด)', 'the day''s bills show it cancelled, with the reason');
select lives_ok($$ select public.void_bill((select id from v where k = 'a'), 'ลูกค้าสั่งผิด') $$, 'a retried request changes nothing');
select pg_temp.logout();

select is((select (status, void_reason, voided_by)::text from public.bills where id = (select id from v where k = 'a')),
  '(voided,ลูกค้าสั่งผิด,00000000-0000-0000-0000-0000000350a1)', 'the bill records who and why');
select is((select uses from public.promotion_codes where code = (select code from v where k = 'coupon')), 0, 'the coupon has its use back');
select is((select count(*)::int from public.promotion_redemptions where bill_id = (select id from v where k = 'a')), 0, 'and is out of the promotion report');
select is((select points from public.customers where id = (select id from v where k = 'mem')), 0, 'the earned points are taken back once');
select is((select count(*)::int from public.notifications where kind = 'bill_voided' and user_id = '00000000-0000-0000-0000-0000000350a0'), 1, 'the owner is told once');
select is((select (cash_sales, cash_refunds, expected)::text from app.drawer_cash((select id from public.cash_drawer_sessions where branch_id = '00000000-0000-0000-0000-0000000350b0'))),
  '(150.00,150.00,500.00)', 'the drawer expects its float again');
select is(app.day_totals('00000000-0000-0000-0000-0000000350b0', app.branch_today('00000000-0000-0000-0000-0000000350b0')) ->> 'paymentsTotal', '0.00', 'the day total is back to zero');

-- ---------------------------------------------------------------------------
-- The coupon works again; points used come back; cash refund of a card payment
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
insert into v (k, id) values ('b', pg_temp.bill());
select public.set_bill_member((select id from v where k = 'b'), (select id from v where k = 'mem'));
select lives_ok($$ select public.apply_promo_code((select id from v where k = 'b'), (select code from v where k = 'coupon')) $$, 'the coupon can be used again');
select pg_temp.logout();
update public.customers set points = 20 where id = (select id from v where k = 'mem');
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
select public.redeem_points((select id from v where k = 'b'), 20);
select pg_temp.pay((select id from v where k = 'b'), 'card');
select pg_temp.logout();
select is((select points from public.customers where id = (select id from v where k = 'mem')), 13, '20 points used, 13 earned on 130 baht');
-- They spend some before the bill is cancelled.
update public.customers set points = 5 where id = (select id from v where k = 'mem');
select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select public.void_bill((select id from v where k = 'b'), 'คืนเงินสด', 'cash');
select pg_temp.logout();
select is((select points from public.customers where id = (select id from v where k = 'mem')), 12, 'points used come back, points earned go');
select is((select cash_refunds from app.drawer_cash((select id from public.cash_drawer_sessions where branch_id = '00000000-0000-0000-0000-0000000350b0'))), 280.00,
  'a card payment refunded in cash comes out of the drawer');
select is((select (t -> 'byMethod' ->> 'card', t -> 'byMethod' ->> 'cash')::text from app.day_totals('00000000-0000-0000-0000-0000000350b0', app.branch_today('00000000-0000-0000-0000-0000000350b0')) t),
  '(130.00,-130.00)', 'and out of the cash total, not the card total');

-- ---------------------------------------------------------------------------
-- Referral: undone with its unused reward; kept once the reward was spent
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
insert into v (k, id) select 'friend', (public.member_by_phone('00000000-0000-0000-0000-0000000350f0', '0811110036', 'เพื่อน', 'v1') ->> 'id')::uuid;
insert into v (k, code) values ('ref', public.member_referral_code((select id from v where k = 'mem')));
insert into v (k, id) values ('f1', pg_temp.bill());
select public.set_bill_member((select id from v where k = 'f1'), (select id from v where k = 'friend'));
select public.apply_promo_code((select id from v where k = 'f1'), (select code from v where k = 'ref'));
select pg_temp.pay((select id from v where k = 'f1'));
insert into v (k, code) select 'reward', c ->> 'code' from jsonb_array_elements(public.member_coupons((select id from v where k = 'mem'))) c where c ->> 'code' like 'RW%';
insert into v (k, id) values ('m1', pg_temp.bill());
select public.set_bill_member((select id from v where k = 'm1'), (select id from v where k = 'mem'));
select lives_ok($$ select public.apply_promo_code((select id from v where k = 'm1'), (select code from v where k = 'reward')) $$, 'the referrer puts the reward on a bill');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select public.void_bill((select id from v where k = 'f1'), 'ยกเลิก');
select pg_temp.logout();
select is((select count(*)::int from public.referrals where referee_id = (select id from v where k = 'friend')), 0, 'the referral is undone');
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
select throws_like($$ select pg_temp.pay((select id from v where k = 'm1')) $$, '%คูปองนี้ถูกยกเลิกแล้ว%', 'its reward cannot be spent, even from an open bill');
select is(jsonb_array_length(public.member_coupons((select id from v where k = 'mem'))), 0, 'and is off the member''s list');
insert into v (k, id) values ('f2', pg_temp.bill());
select public.set_bill_member((select id from v where k = 'f2'), (select id from v where k = 'friend'));
select lives_ok($$ select public.apply_promo_code((select id from v where k = 'f2'), (select code from v where k = 'ref')) $$, 'the friend can use the invitation again');
select pg_temp.pay((select id from v where k = 'f2'));
select public.remove_promo((select id from v where k = 'm1'));
select public.apply_promo_code((select id from v where k = 'm1'), (select c ->> 'code' from jsonb_array_elements(public.member_coupons((select id from v where k = 'mem'))) c where c ->> 'code' like 'RW%'));
select pg_temp.pay((select id from v where k = 'm1'));
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select public.void_bill((select id from v where k = 'f2'), 'ยกเลิก');
select pg_temp.logout();
select is((select count(*)::int from public.referrals where referee_id = (select id from v where k = 'friend')), 1,
  'once the reward was spent the referral stays, so it cannot be farmed');

-- ---------------------------------------------------------------------------
-- Too late: tax invoice, another day, or a closed day
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000350c0');
insert into v (k, id) values ('c', pg_temp.bill()), ('d', pg_temp.bill()), ('e', pg_temp.bill());
select pg_temp.pay((select id from v where k = 'c'));
select pg_temp.pay((select id from v where k = 'd'));
select pg_temp.logout();
update public.bills set closed_at = now() - interval '2 days' where id = (select id from v where k = 'd');
insert into public.tax_invoices select (jsonb_populate_record(null::public.tax_invoices, jsonb_build_object(
  'id', gen_random_uuid(), 'tenant_id', '00000000-0000-0000-0000-0000000350f0', 'branch_id', '00000000-0000-0000-0000-0000000350b0', 'bill_id', (select id from v where k = 'c'), 'number', 'T-1',
  'seller', '{}'::jsonb, 'buyer', '{}'::jsonb, 'subtotal', 200, 'discount', 0, 'service_charge', 0, 'vat', 13.08, 'total', 200,
  'vat_mode', 'inclusive', 'issued_at', now(), 'issued_by', '00000000-0000-0000-0000-0000000350a1', 'period', '2612', 'seq', 1))).*;
select pg_temp.login('00000000-0000-0000-0000-0000000350a1');
select throws_like($$ select public.void_bill((select id from v where k = 'c'), 'x') $$, '%ใบลดหนี้%', 'a bill with a tax invoice needs a credit note');
select throws_like($$ select public.void_bill((select id from v where k = 'd'), 'x') $$, '%เฉพาะบิลของวันนี้%', 'yesterday''s bill stays in yesterday''s books');
select throws_ok($$ select public.void_bill((select id from v where k = 'e'), 'x') $$, 'P0001', 'ยกเลิกได้เฉพาะบิลที่ชำระแล้ว', 'an open bill is not cancelled this way');
select public.close_day('00000000-0000-0000-0000-0000000350b0', null, 0);
select throws_like($$ select public.void_bill((select id from v where k = 'm1'), 'x') $$, '%ปิดรอบวันนี้แล้ว%', 'nor after the day is closed');
select pg_temp.logout();

select * from finish();
rollback;
