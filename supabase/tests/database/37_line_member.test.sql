-- pgTAP: LINE for members. Only the owner connects LINE and nobody reads the
-- token back; the line_* functions are for the server only; invitations follow
-- the referral rules; coupons go only to members who agreed to news and offers.
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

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
  ('00000000-0000-0000-0000-0000000370a0', 'owner37@shop.test'),
  ('00000000-0000-0000-0000-0000000370a1', 'manager37@shop.test'),
  ('00000000-0000-0000-0000-0000000370c0', 'cashier37@shop.test'),
  ('00000000-0000-0000-0000-0000000370a2', 'other37@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000370f0', 'ร้านทดสอบ 37', 'shop-thirtyseven', 'growth', '00000000-0000-0000-0000-0000000370a0'),
  ('00000000-0000-0000-0000-0000000370f1', 'ร้านอื่น 37', 'other-thirtyseven', 'growth', '00000000-0000-0000-0000-0000000370a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000370b0', '00000000-0000-0000-0000-0000000370f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000370f0', '00000000-0000-0000-0000-0000000370a1', 'branch_manager', '00000000-0000-0000-0000-0000000370b0'),
  ('00000000-0000-0000-0000-0000000370f0', '00000000-0000-0000-0000-0000000370c0', 'cashier', '00000000-0000-0000-0000-0000000370b0');
insert into public.menu_items (id, tenant_id, name, price) values ('00000000-0000-0000-0000-0000000370e1', '00000000-0000-0000-0000-0000000370f0', 'ข้าวมันไก่', 100);

-- A takeaway bill of 2 x 100 = 200 baht.
create function pg_temp.bill() returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000370f0', 'branch_id', '00000000-0000-0000-0000-0000000370b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000370e1', 'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(o);
end $$;
create function pg_temp.pay(p_bill uuid, p_method public.payment_method default 'cash') returns void language plpgsql as $$
begin
  perform public.record_payment(gen_random_uuid(), p_bill, p_method, (select total from public.bills where id = p_bill));
end $$;
grant execute on function pg_temp.bill(), pg_temp.pay(uuid, public.payment_method) to authenticated;
create temp table v (k text primary key, id uuid, code text);
grant all on v to authenticated, anon, service_role;

create function pg_temp.server() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $$;

select is(public.liff_shop('00000000-0000-0000-0000-0000000370f0'), null, 'a shop without LINE has no LIFF page');

select pg_temp.login('00000000-0000-0000-0000-0000000370a1');
select throws_ok($$ select public.save_line_settings('00000000-0000-0000-0000-0000000370f0', '1234567890', '1234567890-AbCdEfGh') $$, 'PT403', null, 'a manager cannot connect LINE');
select throws_ok($$ select public.save_line_token('00000000-0000-0000-0000-0000000370f0', repeat('a', 100)) $$, 'PT403', null, 'nor set the token');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000370a0');
select throws_like($$ select public.save_line_settings('00000000-0000-0000-0000-0000000370f0', '1234567890', '9999999999-AbCdEfGh') $$, '%ขึ้นต้นด้วย Channel ID%', 'the LIFF app must be of the same channel');
select lives_ok($$ select public.save_line_settings('00000000-0000-0000-0000-0000000370f0', '1234567890', '1234567890-AbCdEfGh') $$, 'the owner connects LINE Login');
select throws_ok($$ select public.save_line_token('00000000-0000-0000-0000-0000000370f0', 'short') $$, 'P0001', null, 'a cut-off token is refused');
select lives_ok($$ select public.save_line_token('00000000-0000-0000-0000-0000000370f0', repeat('a', 100)) $$, 'and sets the messaging token');
select lives_ok($$ select public.save_line_token('00000000-0000-0000-0000-0000000370f0', repeat('b', 100)) $$, 'and replaces it');
select ok((select token_set_at is not null from public.line_settings), 'they see that a token is set');
select throws_ok($$ select message_secret_id from public.line_settings $$, '42501', null, 'not where it is kept');
select ok(not has_function_privilege('authenticated', 'public.line_message_token(uuid)', 'execute'), 'and cannot read it back');
select is((select count(*)::int from pg_proc f, unnest(array['anon', 'authenticated']) r
            where f.pronamespace = 'public'::regnamespace
              and f.proname in ('line_message_token', 'line_member_home', 'line_set_phone', 'line_set_marketing', 'line_claim_referral', 'finish_line_coupons')
              and has_function_privilege(r, f.oid, 'execute')), 0, 'line functions are for the server only');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where tenant_id = '00000000-0000-0000-0000-0000000370f0' and (old_data::text ~ 'aaaaaaaaaa' or new_data::text ~ 'bbbbbbbbbb')), 0,
  'the token is not in the audit log');

select pg_temp.login('00000000-0000-0000-0000-0000000370a0');
insert into public.promotions (id, tenant_id, name, audience, kind, value, members_only) values
  ('00000000-0000-0000-0000-000000037001', '00000000-0000-0000-0000-0000000370f0', 'คูปอง 50', 'coupon', 'amount', 50, true),
  ('00000000-0000-0000-0000-000000037002', '00000000-0000-0000-0000-0000000370f0', 'เพื่อนใหม่ลด 30', 'referral_friend', 'amount', 30, true),
  ('00000000-0000-0000-0000-000000037003', '00000000-0000-0000-0000-0000000370f0', 'ขอบคุณที่ชวน', 'referral_reward', 'amount', 40, true);
insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id) values ('00000000-0000-0000-0000-0000000370f0', true, '00000000-0000-0000-0000-000000037002', '00000000-0000-0000-0000-000000037003');
select throws_like($$ select public.queue_line_coupons('00000000-0000-0000-0000-000000037001') $$, '%ไม่มีสมาชิก%', 'nobody to send to yet');
select pg_temp.logout();
select is(public.liff_shop('00000000-0000-0000-0000-0000000370f0') -> 'invite' ->> 'value', '30.00', 'the LIFF page shows the friend discount');

-- ---------------------------------------------------------------------------
-- Joining and inviting
-- ---------------------------------------------------------------------------
select pg_temp.server();
select is(public.line_message_token('00000000-0000-0000-0000-0000000370f0'), repeat('b', 100), 'the server reads the current token');
select is(public.line_member_home('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), null, 'unknown until they join');
select public.upsert_line_customer('00000000-0000-0000-0000-0000000370f0', 'Udddddddddddddddddddddddddddddddd', 'ยังไม่ยินยอม', null);
select is(public.line_member_home('00000000-0000-0000-0000-0000000370f0', 'Udddddddddddddddddddddddddddddddd'), null, 'and until they agree to the privacy notice');
select throws_ok($$ select public.line_set_phone('00000000-0000-0000-0000-0000000370f0', 'Udddddddddddddddddddddddddddddddd', '0811110099') $$, 'P0001', 'สมัครสมาชิกก่อน', 'no phone before that either');
select public.upsert_line_customer('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'คนชวน', null, 'v1', true);
select public.upsert_line_customer('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'เพื่อน', null, 'v1', false);
insert into v (k, code) values ('ref', public.line_member_home('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') ->> 'referralCode');
select matches((select code from v where k = 'ref'), '^REF[A-Z2-9]{6}$', 'the member has a code to share');
select throws_ok($$ select public.line_claim_referral('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (select code from v where k = 'ref')) $$, 'P0001', 'ใส่เบอร์โทรก่อน พนักงานใช้เบอร์นี้หาส่วนลดของคุณ', 'a claim needs a phone');
select lives_ok($$ select public.line_set_phone('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '081-111-0037') $$, 'they add their phone');
select throws_ok($$ select public.line_claim_referral('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (select code from v where k = 'ref')) $$, 'P0001', 'ใช้โค้ดชวนเพื่อนของตัวเองไม่ได้', 'nobody claims their own');
select throws_like($$ select public.line_set_phone('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '0811110037') $$, '%ใช้เบอร์นี้ไม่ได้%', 'a number already taken is refused');
select throws_like($$ select public.line_set_phone('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '0811110038') $$, '%แจ้งพนักงาน%', 'and is changed only at the shop');
select public.line_set_phone('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '0811110038');
select throws_ok($$ select public.line_claim_referral('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'REFZZZZZZ') $$, 'P0001', null, 'a wrong invitation is refused');
select lives_ok($$ select public.line_claim_referral('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', (select code from v where k = 'ref')) $$, 'the friend claims the invitation');
select is(public.line_member_home('00000000-0000-0000-0000-0000000370f0', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') -> 'coupons' -> 0 ->> 'promotion', 'เพื่อนใหม่ลด 30', 'and sees the discount');
select throws_ok($$ select public.line_claim_referral('00000000-0000-0000-0000-0000000370f1', 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'REFZZZZZZ') $$, 'P0001', 'สมัครสมาชิกก่อน', 'membership is per shop');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000370c0');
insert into v (k, id) select 'friend', (public.member_by_phone('00000000-0000-0000-0000-0000000370f0', '0811110038') ->> 'id')::uuid;
insert into v (k, id) values ('f1', pg_temp.bill());
select public.set_bill_member((select id from v where k = 'f1'), (select id from v where k = 'friend'));
select is(public.apply_promo_code((select id from v where k = 'f1'), public.member_coupons((select id from v where k = 'friend')) -> 0 ->> 'code') ->> 'amount', '30.00', 'the cashier applies it from the member''s list');
select pg_temp.pay((select id from v where k = 'f1'));
select is(jsonb_array_length(public.member_coupons((select id from v where k = 'friend'))), 0, 'used once, it is gone');
select throws_ok($$ select public.queue_line_coupons('00000000-0000-0000-0000-000000037001') $$, 'PT404', null, 'a cashier cannot send coupons');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Coupons by LINE: consent, one each, no repeats
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000370a0');
select is(public.line_coupon_status('00000000-0000-0000-0000-000000037001') ->> 'eligible', '1', 'only the member who agreed to news and offers');
select is(public.queue_line_coupons('00000000-0000-0000-0000-000000037001'), 1, 'one coupon queued');
select throws_like($$ select public.queue_line_coupons('00000000-0000-0000-0000-000000037001') $$, '%ไม่มีสมาชิก%', 'pressing again does not send twice');
insert into v (k, id) select 'send', (public.take_line_coupons('00000000-0000-0000-0000-000000037001', 50) -> 'sends' -> 0 ->> 'id')::uuid;
select ok((select id is not null from v where k = 'send'), 'the message is taken for sending');
select is(jsonb_array_length(public.take_line_coupons('00000000-0000-0000-0000-000000037001', 50) -> 'sends'), 0, 'and by one sender only');
select ok(not has_function_privilege('authenticated', 'public.finish_line_coupons(jsonb)', 'execute'), 'only the server reports results');
select pg_temp.logout();
select pg_temp.server();
select public.finish_line_coupons(jsonb_build_array(jsonb_build_object('id', (select id from v where k = 'send'), 'status', 'failed', 'error', 'http_500')));
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000370a0');
select is(public.line_coupon_status('00000000-0000-0000-0000-000000037001') ->> 'failed', '1', 'a failure is shown');
select is(public.retry_line_coupons('00000000-0000-0000-0000-000000037001'), 1, 'and can be sent again');
select pg_temp.logout();

select pg_temp.server();
select public.line_set_marketing('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', false);
select is(public.line_member_home('00000000-0000-0000-0000-0000000370f0', 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') ->> 'marketing', 'false', 'the member withdraws consent in LINE');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000370a0');
select is(jsonb_array_length(public.take_line_coupons('00000000-0000-0000-0000-000000037001', 50) -> 'sends'), 0, 'then even a queued message is not sent');
select is((select (status)::text from public.line_coupon_sends), 'skipped', 'it is skipped');
select is((select count(*)::int from public.promotion_codes where promotion_id = '00000000-0000-0000-0000-000000037001' and revoked_at is null), 0, 'and its coupon revoked');
select is(public.line_coupon_status('00000000-0000-0000-0000-000000037001') ->> 'eligible', '0', 'they are no longer in the audience');
select lives_ok($$ select public.save_line_token('00000000-0000-0000-0000-0000000370f0', null) $$, 'the owner disconnects messaging');
select pg_temp.logout();
select is((select count(*)::int from vault.secrets where name = 'line_message_token:00000000-0000-0000-0000-0000000370f0'), 0, 'and the token is erased');
select pg_temp.login('00000000-0000-0000-0000-0000000370a2');
select is((select count(*)::int from public.line_coupon_sends) + (select count(*)::int from public.referral_claims) + (select count(*)::int from public.line_settings), 0,
  'another shop sees nothing of this');
select pg_temp.logout();

select * from finish();
rollback;
