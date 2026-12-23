-- pgTAP: promotions (codes and coupons) and member referrals. Owners set them
-- up; cashiers apply them; limits hold when two bills race for the last use;
-- referrals reward the referrer only when a new member's first bill is paid.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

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
  ('00000000-0000-0000-0000-0000000033a0', 'owner33@shop.test'),
  ('00000000-0000-0000-0000-0000000033c0', 'cashier33@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000033f0', 'ร้านสามสาม', 'shop-thirtythree', 'growth', '00000000-0000-0000-0000-0000000033a0');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000033b0', '00000000-0000-0000-0000-0000000033f0', 'สาขาหนึ่ง', 'ONE'),
  ('00000000-0000-0000-0000-0000000033b1', '00000000-0000-0000-0000-0000000033f0', 'สาขาสอง', 'TWO');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000033f0', '00000000-0000-0000-0000-0000000033c0', 'cashier', '00000000-0000-0000-0000-0000000033b0');
insert into public.menu_items (id, tenant_id, name, price) values
  ('00000000-0000-0000-0000-0000000033e1', '00000000-0000-0000-0000-0000000033f0', 'ข้าวมันไก่', 100);
insert into public.discount_presets (id, tenant_id, name, kind, value) values
  ('00000000-0000-0000-0000-0000000033d1', '00000000-0000-0000-0000-0000000033f0', 'ลด 10%', 'percent', 10);

-- A takeaway bill of 2 × 100 = 200 baht at branch one.
create function pg_temp.bill() returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000033f0',
                                'branch_id', '00000000-0000-0000-0000-0000000033b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000033e1',
                                                  'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(o);
end $$;
create function pg_temp.pay(p_bill uuid) returns void language plpgsql as $$
begin
  perform public.record_payment(gen_random_uuid(), p_bill, 'cash', (select total from public.bills where id = p_bill));
end $$;
grant execute on function pg_temp.bill(), pg_temp.pay(uuid) to authenticated;
create temp table bills_t (k text primary key, id uuid);
create temp table codes_t (k text primary key, code text);
grant all on bills_t, codes_t to authenticated;

-- ---------------------------------------------------------------------------
-- Owner sets up a shared code: 10% up to 30 baht, bills of 100 baht or more.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000033a0');
select lives_ok($$ insert into public.promotions (id, tenant_id, name, audience, kind, value, max_discount, min_subtotal) values
  ('00000000-0000-0000-0000-000000003301', '00000000-0000-0000-0000-0000000033f0', 'ลด 10%', 'code', 'percent', 10, 30, 100) $$,
  'the owner adds a promotion');
select lives_ok($$ select public.add_promo_code('00000000-0000-0000-0000-000000003301', 'save10') $$, 'and a shared code (stored upper case)');
select throws_ok($$ select public.add_promo_code('00000000-0000-0000-0000-000000003301', 'REF12345') $$, 'P0001', null,
  'REF… is kept for referral codes');
select throws_ok($$ delete from public.promotions where id = '00000000-0000-0000-0000-000000003301' $$, '42501', null,
  'promotions are switched off, never deleted');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000033c0');
select throws_ok($$ insert into public.promotions (tenant_id, name, kind, value)
  values ('00000000-0000-0000-0000-0000000033f0', 'ลดเอง', 'percent', 90) $$, '42501', null, 'a cashier cannot add promotions');
select throws_ok($$ select public.add_promo_code('00000000-0000-0000-0000-000000003301', 'MINE') $$, 'PT404', null,
  'nor codes');

insert into bills_t values ('a', pg_temp.bill());
select is(public.apply_promo_code((select id from bills_t where k = 'a'), ' save10 ') ->> 'amount', '20.00',
  'the cashier applies the code: 10% of 200');
select is((select (discount, total)::text from public.bills where id = (select id from bills_t where k = 'a')), '(20.00,180.00)',
  'the bill shows it');
select throws_ok($$ select public.apply_discount_preset((select id from bills_t where k = 'a'), '00000000-0000-0000-0000-0000000033d1') $$,
  'P0001', null, 'it does not combine with a preset unless the owner allows it');
select throws_ok($$ select public.apply_promo_code((select id from bills_t where k = 'a'), 'NOPE') $$, 'P0001', 'ไม่พบโค้ดนี้',
  'unknown codes are refused');
select throws_ok($$ select public.split_bill_evenly((select id from bills_t where k = 'a'), 2) $$, 'P0001', null,
  'a bill with a promotion is not split');
select lives_ok($$ select pg_temp.pay((select id from bills_t where k = 'a')) $$, 'paying records the use');
select pg_temp.logout(); -- uses are for the owner's reports, not the cashier
select is((select (count(*), sum(amount))::text from public.promotion_redemptions where promotion_id = '00000000-0000-0000-0000-000000003301'),
  '(1,20.00)', 'one use, 20 baht');

-- ---------------------------------------------------------------------------
-- Single-use coupons: two open bills may hold the same coupon; only the first
-- paid keeps it.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000033a0');
insert into public.promotions (id, tenant_id, name, audience, kind, value, ends_at) values
  ('00000000-0000-0000-0000-000000003302', '00000000-0000-0000-0000-0000000033f0', 'คูปอง 50', 'coupon', 'amount', 50, now() + interval '30 days'),
  ('00000000-0000-0000-0000-000000003303', '00000000-0000-0000-0000-0000000033f0', 'หมดแล้ว', 'coupon', 'amount', 50, now() - interval '1 day');
insert into codes_t select 'c' || ordinality, code from unnest(public.issue_coupons('00000000-0000-0000-0000-000000003302', 2)) with ordinality code;
insert into codes_t select 'old', code from unnest(public.issue_coupons('00000000-0000-0000-0000-000000003303', 1)) code;
select is((select count(*)::int from codes_t where k like 'c%' and code ~ '^C[A-Z2-9]{7}$'), 2, 'two coupons issued');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000033c0');
insert into bills_t values ('b', pg_temp.bill()), ('c', pg_temp.bill());
select public.apply_promo_code((select id from bills_t where k = 'b'), (select code from codes_t where k = 'c1'));
select public.apply_promo_code((select id from bills_t where k = 'c'), (select code from codes_t where k = 'c1'));
select pg_temp.pay((select id from bills_t where k = 'b'));
select throws_like($$ select pg_temp.pay((select id from bills_t where k = 'c')) $$, '%ถูกใช้ไปแล้ว%',
  'the second bill cannot be paid with a used coupon');
select throws_ok($$ select public.apply_promo_code((select id from bills_t where k = 'c'), (select code from codes_t where k = 'old')) $$,
  'P0001', 'โปรโมชันนี้หมดเวลาแล้ว', 'an ended promotion is refused');
select lives_ok($$ select public.remove_promo((select id from bills_t where k = 'c')) $$, 'the promotion comes off');
select is((select total from public.bills where id = (select id from bills_t where k = 'c')), 200.00, 'and the full price is back');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Referrals: friend gets 30 off their first bill; the referrer gets a coupon.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000033a0');
insert into public.promotions (id, tenant_id, name, audience, kind, value, members_only) values
  ('00000000-0000-0000-0000-000000003304', '00000000-0000-0000-0000-0000000033f0', 'เพื่อนใหม่ลด 30', 'referral_friend', 'amount', 30, true),
  ('00000000-0000-0000-0000-000000003305', '00000000-0000-0000-0000-0000000033f0', 'ขอบคุณที่ชวน 50', 'referral_reward', 'amount', 50, true);
select throws_ok($$ insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id)
  values ('00000000-0000-0000-0000-0000000033f0', true, '00000000-0000-0000-0000-000000003305', '00000000-0000-0000-0000-000000003304') $$,
  'P0001', null, 'the program checks each promotion is made for its role');
select lives_ok($$ insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id)
  values ('00000000-0000-0000-0000-0000000033f0', true, '00000000-0000-0000-0000-000000003304', '00000000-0000-0000-0000-000000003305') $$,
  'the owner turns on referrals');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000033c0');
create temp table mem as select
  (public.member_by_phone('00000000-0000-0000-0000-0000000033f0', '0811110001', 'คนชวน', 'v1') ->> 'id')::uuid as a,
  (public.member_by_phone('00000000-0000-0000-0000-0000000033f0', '0811110002', 'เพื่อน', 'v1') ->> 'id')::uuid as f;
grant select on mem to authenticated;
insert into codes_t values ('ref', public.member_referral_code((select a from mem)));
select matches((select code from codes_t where k = 'ref'), '^REF[A-Z2-9]{6}$', 'a member gets a referral code to share');

insert into bills_t values ('own', pg_temp.bill()), ('f1', pg_temp.bill()), ('f2', pg_temp.bill());
select public.set_bill_member((select id from bills_t where k = 'own'), (select a from mem));
select throws_ok($$ select public.apply_promo_code((select id from bills_t where k = 'own'), (select code from codes_t where k = 'ref')) $$,
  'P0001', 'ใช้โค้ดชวนเพื่อนของตัวเองไม่ได้', 'nobody refers themselves');
select throws_ok($$ select public.apply_promo_code((select id from bills_t where k = 'f1'), (select code from codes_t where k = 'ref')) $$,
  'P0001', null, 'the friend must be a member on the bill');

select public.set_bill_member((select id from bills_t where k = 'f1'), (select f from mem));
select is(public.apply_promo_code((select id from bills_t where k = 'f1'), (select code from codes_t where k = 'ref')) ->> 'amount', '30.00',
  'the new member gets the friend discount');
select pg_temp.pay((select id from bills_t where k = 'f1'));
select pg_temp.logout();
select is((select status from public.referrals where referee_id = (select f from mem)), 'rewarded', 'paid: the referral is recorded');
select pg_temp.login('00000000-0000-0000-0000-0000000033c0');
select is(jsonb_array_length(public.member_coupons((select a from mem))), 1, 'and the referrer holds a reward coupon');

select public.set_bill_member((select id from bills_t where k = 'f2'), (select f from mem));
select throws_ok($$ select public.apply_promo_code((select id from bills_t where k = 'f2'), (select code from codes_t where k = 'ref')) $$,
  'P0001', 'สมาชิกนี้เคยใช้โค้ดชวนเพื่อนแล้ว', 'a friend is referred once');
select public.set_bill_member((select id from bills_t where k = 'own'), null);
select pg_temp.logout();

-- PDPA: erasing the referrer takes their codes and referrals with them.
select pg_temp.login('00000000-0000-0000-0000-0000000033a0');
select public.erase_member((select a from mem));
select is((select count(*)::int from public.referrals where tenant_id = '00000000-0000-0000-0000-0000000033f0')
        + (select count(*)::int from public.promotion_codes where source = 'referral' and tenant_id = '00000000-0000-0000-0000-0000000033f0'),
  0, 'erasing a member removes their referrals and reward coupons');
select pg_temp.logout();

select * from finish();
rollback;
