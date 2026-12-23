-- pgTAP: the member's area. Points are swapped once and never overdrawn; codes can't be
-- guessed; bookings belong to whoever holds their token; news goes only to those who agreed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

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

create function pg_temp.server() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $$;


insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000400a0', 'owner40@shop.test'), ('00000000-0000-0000-0000-0000000400a1', 'manager40@shop.test'), ('00000000-0000-0000-0000-0000000400a2', 'other40@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000400f0', 'ร้านทดสอบ 40', 'shop-forty', 'growth', '00000000-0000-0000-0000-0000000400a0'), ('00000000-0000-0000-0000-0000000400f1', 'ร้านอื่น 40', 'other-forty', 'growth', '00000000-0000-0000-0000-0000000400a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000400b0', '00000000-0000-0000-0000-0000000400f0', 'สาขาหนึ่ง', 'ONE'), ('00000000-0000-0000-0000-0000000400b9', '00000000-0000-0000-0000-0000000400f1', 'อื่น', 'OTH');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values ('00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400a1', 'branch_manager', '00000000-0000-0000-0000-0000000400b0');
insert into public.menu_items (id, tenant_id, name, price) values ('00000000-0000-0000-0000-0000000400e1', '00000000-0000-0000-0000-0000000400f0', 'ชาไทย', 45), ('00000000-0000-0000-0000-0000000400e9', '00000000-0000-0000-0000-0000000400f1', 'อื่น', 45);
insert into public.customers (id, tenant_id, line_user_id, display_name, points, privacy_notice_version, privacy_consented_at, marketing_consent_at) values
  ('00000000-0000-0000-0000-0000000400c1', '00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), 'เอ', 100, '1', now(), now()), ('00000000-0000-0000-0000-0000000400c2', '00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), 'บี', 5, '1', now(), null);
insert into public.promotions (id, tenant_id, name, audience, kind, value, show_to_members, per_customer_limit) values
  ('00000000-0000-0000-0000-0000000400d1', '00000000-0000-0000-0000-0000000400f0', 'ชาฟรี', 'coupon', 'amount', 45, false, null), ('00000000-0000-0000-0000-0000000400d2', '00000000-0000-0000-0000-0000000400f0', 'เปิดร้าน', 'code', 'percent', 10, true, 1),
  ('00000000-0000-0000-0000-0000000400d3', '00000000-0000-0000-0000-0000000400f0', 'ลับ', 'code', 'percent', 20, false, null), ('00000000-0000-0000-0000-0000000400d9', '00000000-0000-0000-0000-0000000400f1', 'อื่น', 'coupon', 'amount', 10, false, null);
insert into public.promotion_codes (id, tenant_id, promotion_id, code, customer_id, max_uses) values
  ('00000000-0000-0000-0000-000000040071', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d2', 'OPEN10', null, null), ('00000000-0000-0000-0000-000000040072', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d3', 'SECRET20', null, null),
  ('00000000-0000-0000-0000-000000040073', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d1', 'CPAPER01', null, 1), ('00000000-0000-0000-0000-000000040074', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d1', 'CTHEIRS1', '00000000-0000-0000-0000-0000000400c2', 1), ('00000000-0000-0000-0000-000000040079', '00000000-0000-0000-0000-0000000400f1', '00000000-0000-0000-0000-0000000400d9', 'CELSE001', null, 1);

select throws_ok($$ update public.promotions set show_to_members = true where id = '00000000-0000-0000-0000-0000000400d1' $$, '23514', null, 'coupons are not shown to everyone');

-- Owner's side.
select pg_temp.login('00000000-0000-0000-0000-0000000400a1');
select throws_ok($$ insert into public.rewards (tenant_id, promotion_id, points) values ('00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d1', 1) $$, '42501', null, 'a branch manager cannot add rewards');
select throws_ok($$ insert into public.member_posts (tenant_id, kind, title) values ('00000000-0000-0000-0000-0000000400f0', 'news', 'x') $$, '42501', null, 'nor news');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000400a0');
select throws_ok($$ insert into public.rewards (tenant_id, promotion_id, points) values ('00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d2', 60) $$, 'P0001', null, 'a reward is a coupon');
select throws_ok($$ insert into public.rewards (tenant_id, promotion_id, points) values ('00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d9', 60) $$, '23503', null, 'of the same shop');
insert into public.rewards (tenant_id, promotion_id, points, stock) values ('00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400d1', 60, 1);
select throws_ok($$ insert into public.member_posts (tenant_id, kind, title, menu_item_id) values ('00000000-0000-0000-0000-0000000400f0', 'menu', 'x', '00000000-0000-0000-0000-0000000400e9') $$, '23503', null, 'a post shows the shop''s own dish');
insert into public.member_posts (tenant_id, kind, title, menu_item_id) values ('00000000-0000-0000-0000-0000000400f0', 'menu', 'ชาไทยมาแล้ว', '00000000-0000-0000-0000-0000000400e1');
insert into public.member_posts (tenant_id, kind, title, ends_at) values ('00000000-0000-0000-0000-0000000400f0', 'news', 'เก่าแล้ว', now() - interval '1 day');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000400a2');
select is((select count(*) from public.rewards) + (select count(*) from public.member_posts), 0::bigint, 'another shop sees none of it');
select pg_temp.logout();
select ok(not has_function_privilege('authenticated', 'public.' || f, 'execute') and not has_function_privilege('anon', 'public.' || f, 'execute'), f || ' is for the server')
  from unnest(array['line_member_area(uuid,text)', 'line_redeem_reward(uuid,text,uuid,uuid)', 'line_save_code(uuid,text,text)',
                    'line_attach_booking(uuid,text,uuid)', 'line_cancel_booking(uuid,text,uuid)']) f;
create temp table v (k text primary key, id uuid, j jsonb);
grant all on v to authenticated, anon, service_role;
insert into v (k, id) select 'reward', id from public.rewards where tenant_id = '00000000-0000-0000-0000-0000000400f0';
insert into v (k, id) select 'post', id from public.member_posts where title = 'ชาไทยมาแล้ว';

-- The page.
select pg_temp.server();
insert into v (k, j) values ('area', public.line_member_area('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32)));
select is((select jsonb_path_query_array(j, '$.promotions[*].code') from v where k = 'area'), '["OPEN10"]'::jsonb, 'only promotions the shop shows');
select is((select jsonb_path_query_array(j, '$.posts[*].title') from v where k = 'area'), '["ชาไทยมาแล้ว"]'::jsonb, 'posts that are still on');
select is((select (j -> 'rewards' -> 0 ->> 'points')::int from v where k = 'area'), 60, 'and the reward with its price');
select throws_ok($$ select public.line_member_area('00000000-0000-0000-0000-0000000400f0', 'U' || repeat('9', 32)) $$, 'P0001', null, 'nobody before they join');

-- Swapping points.
select throws_ok(format($$ select public.line_redeem_reward('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), %L, '00000000-0000-0000-0000-000000040091') $$, (select id from v where k = 'reward')), 'P0001', null, 'too few points');
select public.line_redeem_reward('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), (select id from v where k = 'reward'), '00000000-0000-0000-0000-000000040092');
select public.line_redeem_reward('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), (select id from v where k = 'reward'), '00000000-0000-0000-0000-000000040092');
select is((select points from public.customers where id = '00000000-0000-0000-0000-0000000400c1'), 40, 'points are taken once, even when asked twice');
select is((select sum(delta) from public.points_ledger where customer_id = '00000000-0000-0000-0000-0000000400c1'), -60::bigint, 'and written down');
select is((select count(*) from public.promotion_codes where customer_id = '00000000-0000-0000-0000-0000000400c1' and source = 'reward'), 1::bigint, 'for one coupon');
update public.customers set points = 100 where id = '00000000-0000-0000-0000-0000000400c1';
select throws_ok(format($$ select public.line_redeem_reward('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), %L, '00000000-0000-0000-0000-000000040093') $$, (select id from v where k = 'reward')), 'P0001', null, 'none left');

-- Codes.
select is(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), ' open 10 '), null, 'a public code is kept');
select is(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), 'cpaper01'), null, 'a coupon nobody owns becomes theirs');
select is((select customer_id from public.promotion_codes where code = 'CPAPER01'), '00000000-0000-0000-0000-0000000400c1'::uuid, 'and only theirs');
select isnt(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), 'CPAPER01'), null, 'so nobody else can take it');
select isnt(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), 'CTHEIRS1'), null, 'nor one of another member');
select isnt(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), 'CELSE001'), null, 'nor one of another shop');
select pg_temp.logout();
select ok(app.coupons_of('00000000-0000-0000-0000-0000000400c1') @> '[{"code":"OPEN10"},{"code":"CPAPER01"}]', 'both are in the wallet');
select pg_temp.server();
select public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), 'NOPE' || i) from generate_series(1, 10) i;
select matches(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), 'SECRET20'), 'หลายครั้ง', 'after ten wrong codes even a right one waits');
select pg_temp.logout();
update public.member_code_tries set since = now() - interval '61 minutes' where customer_id = '00000000-0000-0000-0000-0000000400c2';
select pg_temp.server();
select is(public.line_save_code('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), 'SECRET20'), null, 'an hour later it works');
select pg_temp.logout();

-- Bookings.
insert into public.reservations (id, tenant_id, branch_id, party, starts_at, ends_at, source, name, phone, privacy_notice_version) values
  ('00000000-0000-0000-0000-000000040081', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400b0', 2, now() + interval '1 day', now() + interval '26 hours', 'online', 'เอ', '0811111111', '1'),
  ('00000000-0000-0000-0000-000000040082', '00000000-0000-0000-0000-0000000400f0', '00000000-0000-0000-0000-0000000400b0', 2, now() - interval '2 days', now() - interval '46 hours', 'online', 'เอ', '0811111111', '1'),
  ('00000000-0000-0000-0000-000000040089', '00000000-0000-0000-0000-0000000400f1', '00000000-0000-0000-0000-0000000400b9', 2, now() + interval '1 day', now() + interval '26 hours', 'online', 'เอ', '0811111111', '1');
insert into public.reservation_links (reservation_id, token) values ('00000000-0000-0000-0000-000000040081', '00000000-0000-0000-0000-000000040051'), ('00000000-0000-0000-0000-000000040082', '00000000-0000-0000-0000-000000040052'), ('00000000-0000-0000-0000-000000040089', '00000000-0000-0000-0000-000000040059') on conflict (reservation_id) do update set token = excluded.token;
select pg_temp.server();
select public.line_attach_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), '00000000-0000-0000-0000-000000040051'), public.line_attach_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), '00000000-0000-0000-0000-000000040052'), public.line_attach_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), '00000000-0000-0000-0000-000000040059');
select public.line_attach_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), '00000000-0000-0000-0000-000000040051');
select is(jsonb_array_length(public.line_member_area('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32)) -> 'bookings'), 1, 'the coming booking is on the page');
select is(jsonb_array_length(public.line_member_area('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32)) -> 'bookings'), 0, 'not on somebody else''s, who came second');
select throws_ok($$ select public.line_cancel_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('b',32), '00000000-0000-0000-0000-000000040081') $$, 'PT404', null, 'who cannot cancel it either');
select public.line_cancel_booking('00000000-0000-0000-0000-0000000400f0', 'U'||repeat('a',32), '00000000-0000-0000-0000-000000040081');
select is((select status from public.reservations where id = '00000000-0000-0000-0000-000000040081'), 'cancelled', 'the member can');
select pg_temp.logout();
select is((select customer_id from public.reservations where id = '00000000-0000-0000-0000-000000040089'), null, 'a booking at another shop is left alone');

-- News in LINE.
select pg_temp.login('00000000-0000-0000-0000-0000000400a0');
select throws_ok(format('select public.queue_line_post(%L)', (select id from v where k = 'post')), 'P0001', null, 'LINE has to be connected');
select public.save_line_token('00000000-0000-0000-0000-0000000400f0', repeat('t', 100));
select is(public.queue_line_post((select id from v where k = 'post')), 1, 'only the member who agreed is queued');
select is(public.queue_line_post((select id from v where k = 'post')), 0, 'and never twice for one post');
select pg_temp.logout();
update public.customers set marketing_consent_at = null where id = '00000000-0000-0000-0000-0000000400c1';
select pg_temp.login('00000000-0000-0000-0000-0000000400a0');
select is(jsonb_array_length(public.take_line_post((select id from v where k = 'post'), 10) -> 'sends'), 0, 'someone who opted out since gets nothing');
select is((public.line_post_status((select id from v where k = 'post')) ->> 'skipped')::int, 1, 'and is counted as skipped');
select ok(public.export_member('00000000-0000-0000-0000-0000000400c1') ?& array['rewards', 'savedCodes', 'bookings', 'newsReceived', 'bills'], 'a member''s copy has it all');
select public.erase_member('00000000-0000-0000-0000-0000000400c1');
select pg_temp.logout();
select is((select count(*) from public.reservations where id in ('00000000-0000-0000-0000-000000040081', '00000000-0000-0000-0000-000000040082') and (name is not null or phone is not null)), 0::bigint, 'erasing a member clears their finished bookings');
select is((select count(*) from public.reward_redemptions where customer_id = '00000000-0000-0000-0000-0000000400c1'), 0::bigint, 'and their swaps');

select * from finish();
rollback;
