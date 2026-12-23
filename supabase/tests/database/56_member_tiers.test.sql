-- pgTAP: member levels follow what was paid in 12 months; offers for a level are checked at the counter and in LINE.
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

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
create function pg_temp.id(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000005600' || lpad(to_hex(n), 2, '0'))::uuid $$;
grant execute on function pg_temp.id(int) to authenticated, anon;

-- 160 owner, 161 cashier; 240 shop, 241 another; 176 branch; 1 silver member, 2 gold member, 3 new member.
insert into auth.users (id, email) values (pg_temp.id(160), 'owner56@shop.test'), (pg_temp.id(161), 'cashier56@shop.test'), (pg_temp.id(162), 'other56@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  (pg_temp.id(240), 'ร้านทดสอบ 56', 'shop-fiftysix', 'growth', pg_temp.id(160)), (pg_temp.id(241), 'ร้านอื่น 56', 'other-fiftysix', 'growth', pg_temp.id(162));
insert into public.branches (id, tenant_id, name, code) values (pg_temp.id(176), pg_temp.id(240), 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values (pg_temp.id(240), pg_temp.id(161), 'cashier', pg_temp.id(176));
insert into public.loyalty_programs (tenant_id, enabled, baht_per_point, point_value, min_redeem) values (pg_temp.id(240), true, 10, 1, 1);
insert into public.customers (id, tenant_id, line_user_id, display_name, points, privacy_notice_version, privacy_consented_at, marketing_consent_at)
select pg_temp.id(n), pg_temp.id(240), 'U' || repeat(l, 32), l, 500, '1', now(), now() from (values (1, 'a'), (2, 'b'), (3, 'c')) v(n, l);
insert into public.customer_profiles (customer_id, tenant_id, birthday)
select pg_temp.id(n), pg_temp.id(240), (now() at time zone 'Asia/Bangkok')::date - interval '30 years' from generate_series(1, 2) n;
create function pg_temp.bill(p_id int, p_customer int, p_total numeric, p_ago interval, p_status text default 'paid') returns void language sql as $$
  insert into public.bills (id, tenant_id, branch_id, customer_id, status, subtotal, total, opened_at, closed_at)
  values (pg_temp.id(p_id), pg_temp.id(240), pg_temp.id(176), pg_temp.id(p_customer), p_status::public.bill_status, p_total, p_total, now() - p_ago, case when p_status = 'paid' then now() - p_ago end) $$;
select pg_temp.bill(20, 1, 1500, '30 days');
select pg_temp.bill(21, 1, 9000, '13 months');
select pg_temp.bill(22, 2, 4000, '30 days');
select pg_temp.bill(23, 2, 2000, '40 days');
insert into public.promotions (id, tenant_id, name, audience, kind, value) values
  (pg_temp.id(50), pg_temp.id(240), 'ของขวัญวันเกิด', 'coupon', 'amount', 100), (pg_temp.id(51), pg_temp.id(240), 'โค้ดทอง', 'code', 'amount', 50),
  (pg_temp.id(52), pg_temp.id(240), 'คูปองทอง', 'coupon', 'amount', 70);
insert into public.promotion_codes (tenant_id, promotion_id, code) values (pg_temp.id(240), pg_temp.id(51), 'GOLD50');
insert into public.promotion_codes (tenant_id, promotion_id, code, max_uses, source) values (pg_temp.id(240), pg_temp.id(52), 'CGOLD70', 1, 'batch');
insert into public.rewards (id, tenant_id, promotion_id, points) values (pg_temp.id(60), pg_temp.id(240), pg_temp.id(52), 10);

-- Setting levels up
select pg_temp.login(pg_temp.id(161));
select throws_ok($$ insert into public.member_tiers (tenant_id, name, min_spend) values (pg_temp.id(240), 'x', 1) $$, '42501', null, 'a cashier sets no levels');
select pg_temp.logout();
select pg_temp.login(pg_temp.id(160));
select is((public.member_overview(pg_temp.id(240), 7) -> 'tiers'), '[]'::jsonb, 'a shop starts without levels');
insert into public.member_tiers (id, tenant_id, name, min_spend, points_multiplier, birthday_promotion_id) values
  (pg_temp.id(70), pg_temp.id(240), 'Member', 0, 1, null), (pg_temp.id(71), pg_temp.id(240), 'Silver', 1000, 1.5, null), (pg_temp.id(72), pg_temp.id(240), 'Gold', 5000, 2, pg_temp.id(50));
select throws_ok($$ insert into public.member_tiers (tenant_id, name, min_spend) values (pg_temp.id(240), 'Other', 1000) $$, '23505', null, 'two levels never start at the same amount');
select throws_ok($$ insert into public.member_tiers (tenant_id, name, min_spend) values (pg_temp.id(241), 'Other', 1) $$, '42501', null, 'nor another shop''s');
select throws_ok($$ update public.member_tiers set birthday_promotion_id = pg_temp.id(51) where id = pg_temp.id(71) $$, 'P0001', null, 'a birthday gift is a coupon');
select throws_ok($$ update public.member_tiers set points_multiplier = 6 where id = pg_temp.id(71) $$, '23514', null, 'points times six is a typing mistake');
select throws_ok($$ update public.promotions set min_tier_id = pg_temp.id(72) where id = pg_temp.id(51) $$, '23514', null, 'an offer for a level is for members');
update public.promotions set min_tier_id = pg_temp.id(72), members_only = true, show_to_members = audience = 'code' where id in (pg_temp.id(51), pg_temp.id(52));
select throws_ok($$ delete from public.member_tiers where id = pg_temp.id(72) $$, '23503', null, 'a level an offer is for stays');

-- Who is where
select is(public.member_tier(pg_temp.id(1)) ->> 'name', 'Silver', 'a bill from over a year ago no longer counts');
select is(public.member_tier(pg_temp.id(2)) ->> 'name', 'Gold', 'bills add up');
select is(public.member_tier(pg_temp.id(3)) ->> 'name', 'Member', 'everyone starts at zero');
select is((select string_agg(r ->> 'tier', ',' order by r ->> 'displayName') from jsonb_array_elements(public.list_members(pg_temp.id(240)) -> 'rows') r), 'Silver,Gold,Member', 'the list shows levels');
select is((public.list_members(pg_temp.id(240), p_tier => pg_temp.id(72)) ->> 'total')::int, 1, 'and filters by one');
select is((select string_agg(t ->> 'members', ',') from jsonb_array_elements(public.member_overview(pg_temp.id(240), 7) -> 'tiers') t), '1,1,1', 'the dashboard counts each level');
select pg_temp.logout();
select pg_temp.login(pg_temp.id(161));
select is((select string_agg(r ->> 'tier', ',' order by r ->> 'displayName') from jsonb_array_elements(public.list_members(pg_temp.id(240)) -> 'rows') r), 'Silver,Gold,Member', 'staff of one branch see the same levels');
select pg_temp.logout();
select pg_temp.login(pg_temp.id(162));
select is(public.member_tier(pg_temp.id(2)), null, 'another shop learns nothing');
select is((select count(*)::int from app.tiers_of_members(pg_temp.id(240), null)), 0, 'nor by asking directly');
select is(public.can_manage_promotions(pg_temp.id(240)), false, 'and may not touch this shop''s menus');
select throws_ok($$ select app.member_spend(pg_temp.id(240), null) $$, '42501', null, 'what members paid is not for asking');
select pg_temp.logout();

-- Points at the level, and moving up and down
select pg_temp.bill(30, 1, 3600, '0', 'open');
update public.bills set status = 'paid', closed_at = now() where id = pg_temp.id(30);
select is((select points_earned from public.bills where id = pg_temp.id(30)), 540, '3,600 at 1.5 times: the level before this bill');
select is((app.tier_of(pg_temp.id(240), pg_temp.id(1))).name, 'Gold', 'which lifts the member');
select pg_temp.login(pg_temp.id(160));
select public.void_bill(pg_temp.id(30), 'ลงผิดคน', 'cash');
select pg_temp.logout();
select is((app.tier_of(pg_temp.id(240), pg_temp.id(1))).name, 'Silver', 'cancelling it puts them back');
select is((select points from public.customers where id = pg_temp.id(1)), 500, 'with their points');

-- At the counter
select pg_temp.bill(31, 1, 500, '0', 'open');
select pg_temp.bill(32, 2, 500, '0', 'open');
insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind) select pg_temp.id(240), pg_temp.id(n), 'x', 1, 500, 500, 'item' from (values (31), (32)) v(n);
select pg_temp.login(pg_temp.id(161));
select throws_like($$ select public.apply_promo_code(pg_temp.id(31), 'GOLD50') $$, '%Gold%', 'a silver member cannot use a gold code');
select throws_like($$ select public.apply_promo_code(pg_temp.id(31), 'CGOLD70') $$, '%Gold%', 'nor a gold coupon someone gave them');
select is((public.apply_promo_code(pg_temp.id(32), 'GOLD50') ->> 'amount')::numeric, 50.00, 'a gold member can');
select public.set_bill_member(pg_temp.id(32), pg_temp.id(1));
select is((select promotion_id from public.bills where id = pg_temp.id(32)), null, 'and it goes when the bill is given to someone else');
select pg_temp.logout();

-- In LINE
select is(public.line_member_area(pg_temp.id(240), 'U' || repeat('a', 32)) #>> '{promotions,0,locked}', 'true', 'a silver member sees the gold offer');
select is(public.line_member_area(pg_temp.id(240), 'U' || repeat('a', 32)) #>> '{promotions,0,code}', null, 'but not its code');
select is(public.line_member_area(pg_temp.id(240), 'U' || repeat('b', 32)) #>> '{promotions,0,code}', 'GOLD50', 'a gold member gets the code');
select is((public.line_member_area(pg_temp.id(240), 'U' || repeat('a', 32)) #>> '{tier,next,missing}')::numeric, 3500.00, 'what is missing for the next level');
select matches(public.line_save_code(pg_temp.id(240), 'U' || repeat('a', 32), 'GOLD50'), 'Gold', 'saving the code is refused');
select throws_like($$ select public.line_redeem_reward(pg_temp.id(240), 'U' || repeat('a', 32), pg_temp.id(60), pg_temp.id(80)) $$, '%Gold%', 'so is the gold reward');
select lives_ok($$ select public.line_redeem_reward(pg_temp.id(240), 'U' || repeat('b', 32), pg_temp.id(60), pg_temp.id(81)) $$, 'gold swaps points for it');
select is((public.line_member_home(pg_temp.id(240), 'U' || repeat('b', 32)) -> 'coupons') @> '[{"promotion": "ของขวัญวันเกิด"}]', true, 'the birthday coupon comes with the visit');
select public.line_member_home(pg_temp.id(240), 'U' || repeat('b', 32));
select is((select count(*)::int from public.promotion_codes where source = 'birthday'), 1, 'once a year, and not at a level without one');
delete from public.promotion_redemptions where customer_id = pg_temp.id(2);
update public.promotion_codes set expires_at = now() - interval '1 second' where source = 'birthday';
select is((public.line_member_home(pg_temp.id(240), 'U' || repeat('b', 32)) -> 'coupons') @> '[{"promotion": "ของขวัญวันเกิด"}]', false, 'after the month it is gone');

-- Menus and groups
insert into public.line_menus (tenant_id, tier_id, rich_menu_id, image_path, buttons) values
  (pg_temp.id(240), pg_temp.id(72), 'richmenu-gold', pg_temp.id(240) || '/line-menu/a.jpg', '{wallet,rewards,news}');
select is(public.line_menu_changes(pg_temp.id(240)), jsonb_build_array(jsonb_build_object('customerId', pg_temp.id(2), 'to', 'U' || repeat('b', 32), 'menu', 'richmenu-gold')), 'the gold member is due the gold menu');
select public.line_menu_linked(pg_temp.id(240), 'richmenu-gold', array[pg_temp.id(2)]);
select is(public.line_menu_changes(pg_temp.id(240)), '[]'::jsonb, 'once');
update public.bills set status = 'voided', voided_at = now(), void_reason = 'x' where id = pg_temp.id(22);
select is(public.line_menu_changes(pg_temp.id(240)) -> 0 -> 'menu', 'null'::jsonb, 'and loses it on the way down');
select pg_temp.login(pg_temp.id(160));
select public.save_line_token(pg_temp.id(240), repeat('t', 100));
select is((public.line_coupon_status(pg_temp.id(50), jsonb_build_object('tier', pg_temp.id(71))) ->> 'eligible')::int, 2, 'coupons go to a level');
select is((public.line_coupon_status(pg_temp.id(52), null) ->> 'eligible')::int, 0, 'a gold coupon is never sent below gold');
select throws_ok($$ select public.line_coupon_status(pg_temp.id(50), '{"tier": "00000000-0000-0000-0000-000000000001"}') $$, 'P0001', null, 'an unknown level is refused, not ignored');
select throws_ok($$ select public.line_menu_changes(pg_temp.id(240)) $$, '42501', null, 'LINE ids stay on the server');
select pg_temp.logout();

select * from finish();
rollback;
