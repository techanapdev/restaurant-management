-- pgTAP: a shop's customers are its own; birthday, gender and email are seen only by those who
-- manage members; members change only themselves; pictures stay in the shop's folder.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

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


insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000005400a0', 'owner54@shop.test'), ('00000000-0000-0000-0000-0000005400a1', 'cashier54@shop.test'), ('00000000-0000-0000-0000-0000005400a2', 'other54@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000005400f0', 'ร้านทดสอบ 54', 'shop-fiftyfour', 'growth', '00000000-0000-0000-0000-0000005400a0'), ('00000000-0000-0000-0000-0000005400f1', 'ร้านอื่น 54', 'other-fiftyfour', 'growth', '00000000-0000-0000-0000-0000005400a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000005400b0', '00000000-0000-0000-0000-0000005400f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values ('00000000-0000-0000-0000-0000005400f0', '00000000-0000-0000-0000-0000005400a1', 'cashier', '00000000-0000-0000-0000-0000005400b0');
-- The same LINE user is a customer of both shops.
insert into public.customers (id, tenant_id, line_user_id, display_name, phone, points, privacy_notice_version, privacy_consented_at, marketing_consent_at, first_seen_at, last_seen_at) values
  ('00000000-0000-0000-0000-0000005400c1', '00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), 'เอ 100%', '0810000541', 10, '1', now(), now(), now(), now()),
  ('00000000-0000-0000-0000-0000005400c2', '00000000-0000-0000-0000-0000005400f0', 'U'||repeat('b',32), 'บี', '0810000542', 0, '1', now(), null, now() - interval '10 days', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000005400c3', '00000000-0000-0000-0000-0000005400f0', 'U'||repeat('c',32), 'แค่เปิดดู', null, 0, null, null, null, now(), now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000005400c9', '00000000-0000-0000-0000-0000005400f1', 'U'||repeat('a',32), 'เอ', '0810000541', 7, '1', now(), null, now(), now());
insert into public.promotions (id, tenant_id, name, audience, kind, value, show_to_members) values ('00000000-0000-0000-0000-0000005400d1', '00000000-0000-0000-0000-0000005400f0', 'เปิดร้าน', 'code', 'percent', 10, true);
insert into public.promotion_codes (tenant_id, promotion_id, code) values ('00000000-0000-0000-0000-0000005400f0', '00000000-0000-0000-0000-0000005400d1', 'OPEN54');

-- Pictures.
select throws_ok($$ update public.tenants set cover_path = '00000000-0000-0000-0000-0000005400f1/cover/a.webp' where id = '00000000-0000-0000-0000-0000005400f0' $$, '23514', null, 'a cover comes from the shop''s own folder');
select throws_ok($$ update public.promotions set image_path = '00000000-0000-0000-0000-0000005400f0/cover/a.webp' where id = '00000000-0000-0000-0000-0000005400d1' $$, '23514', null, 'a promotion picture from the promotions folder');
select lives_ok($$ update public.tenants set cover_path = '00000000-0000-0000-0000-0000005400f0/cover/a.webp' where id = '00000000-0000-0000-0000-0000005400f0' $$, 'its own cover is fine');
select lives_ok($$ update public.promotions set image_path = '00000000-0000-0000-0000-0000005400f0/promotions/a.jpg' where id = '00000000-0000-0000-0000-0000005400d1' $$, 'and its own promotion picture');
select is(app.member_area('00000000-0000-0000-0000-0000005400f0', null) -> 'promotions' -> 0 ->> 'imagePath', '00000000-0000-0000-0000-0000005400f0/promotions/a.jpg', 'members see the picture');
select pg_temp.login('00000000-0000-0000-0000-0000005400a0');
update public.tenants set cover_path = '00000000-0000-0000-0000-0000005400f0/cover/b.webp' where id = '00000000-0000-0000-0000-0000005400f0';
select is((select cover_path from public.tenants where id = '00000000-0000-0000-0000-0000005400f0'), '00000000-0000-0000-0000-0000005400f0/cover/b.webp', 'the owner changes the cover');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000005400a1');
update public.tenants set cover_path = null where id = '00000000-0000-0000-0000-0000005400f0';
select pg_temp.logout();
select is((select cover_path from public.tenants where id = '00000000-0000-0000-0000-0000005400f0'), '00000000-0000-0000-0000-0000005400f0/cover/b.webp', 'a cashier does not');

-- Members change their own profile, through the server.
select ok(not has_function_privilege('authenticated', 'public.line_set_profile(uuid,text,text,date,text,text)', 'execute')
      and not has_function_privilege('anon', 'public.line_set_profile(uuid,text,text,date,text,text)', 'execute'), 'line_set_profile is for the server');
select pg_temp.server();
select lives_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), '2', make_date(1990, extract(month from now() at time zone 'Asia/Bangkok')::int, 1), 'female', ' A@Example.com ') $$, 'a member fills in their profile');
select lives_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('b',32), '2', null, 'male', null) $$, 'one part alone is fine');
select throws_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), '2', current_date + 2, null, null) $$, 'P0001', null, 'nobody is born tomorrow');
select throws_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), '2', null, 'x', null) $$, '23514', null, 'an unknown gender is refused');
select throws_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), '2', null, null, 'nope') $$, '23514', null, 'a broken email is refused');
select throws_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32), null, null, 'male', null) $$, 'P0001', null, 'the notice shown is recorded, always');
select throws_ok($$ select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('c',32), '2', null, 'male', null) $$, 'P0001', null, 'someone who has not joined has no profile');
select is(public.line_member_home('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('a',32)) -> 'profile' ->> 'email', 'a@example.com', 'the member sees what they saved');
select is(public.line_member_home('00000000-0000-0000-0000-0000005400f1', 'U'||repeat('a',32)) -> 'profile', 'null'::jsonb, 'their other shop knows nothing of it');
select pg_temp.logout();
select is((select privacy_notice_version from public.customers where id = '00000000-0000-0000-0000-0000005400c1'), '2', 'the newer notice is on record');

-- Who sees what.
select pg_temp.login('00000000-0000-0000-0000-0000005400a0');
create temp table l as select public.list_members('00000000-0000-0000-0000-0000005400f0') as j;
select is((select (j ->> 'total')::int from l), 3, 'the owner sees the shop''s customers and no one else''s');
select is((select j -> 'rows' -> 0 ->> 'email' from l), 'a@example.com', 'with their profile');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_birth_month => extract(month from now() at time zone 'Asia/Bangkok')::int) ->> 'total')::int, 1, 'born this month');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_gender => 'male') ->> 'total')::int, 1, 'by gender');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_marketing => true) ->> 'total')::int, 1, 'by consent to news');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_search => '%') ->> 'total')::int, 1, 'a percent sign is a letter, not a wildcard');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_search => '081-000-0542') ->> 'total')::int, 1, 'a phone is found however it is written');
select is(jsonb_array_length(public.list_members('00000000-0000-0000-0000-0000005400f0', p_page => 2, p_size => 2) -> 'rows'), 1, 'the second page has the rest');
select is(public.member_overview('00000000-0000-0000-0000-0000005400f0', 7) - 'days', '{"members": 2, "notMembers": 1, "tiers": [], "joined": 1, "joinedBefore": 1, "onLine": 2, "marketing": 1, "birthdays": 1}'::jsonb, 'someone who only looked is not a member');
select is((public.list_members('00000000-0000-0000-0000-0000005400f1') ->> 'total')::int, 0, 'another shop''s list is empty');
select throws_ok($$ insert into public.customer_profiles (customer_id, tenant_id, gender) values ('00000000-0000-0000-0000-0000005400c3', '00000000-0000-0000-0000-0000005400f0', 'male') $$, '42501', null, 'staff do not write profiles');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000005400a1');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0') ->> 'total')::int, 3, 'a cashier finds members');
select is((select count(*) from jsonb_array_elements(public.list_members('00000000-0000-0000-0000-0000005400f0') -> 'rows') r where r ->> 'email' is not null or r ->> 'birthday' is not null or r ->> 'gender' is not null), 0::bigint, 'without their profiles');
select is((public.list_members('00000000-0000-0000-0000-0000005400f0', p_gender => 'male') ->> 'total')::int, 0, 'and cannot find out by filtering');
select is(public.member_overview('00000000-0000-0000-0000-0000005400f0', 7) -> 'birthdays', 'null'::jsonb, 'nor by counting');
select pg_temp.logout();

-- Copies and erasing cover the profile; clearing it leaves nothing behind.
select pg_temp.login('00000000-0000-0000-0000-0000005400a0');
select is(public.export_member('00000000-0000-0000-0000-0000005400c1') -> 'member' -> 'profile' ->> 'gender', 'female', 'a copy of the data has the profile');
select lives_ok($$ select public.erase_member('00000000-0000-0000-0000-0000005400c1') $$, 'the owner erases them');
select pg_temp.logout();
select is((select count(*) from public.customer_profiles where customer_id = '00000000-0000-0000-0000-0000005400c1'), 0::bigint, 'the profile went too');
select pg_temp.server();
select public.line_set_profile('00000000-0000-0000-0000-0000005400f0', 'U'||repeat('b',32), '2', null, null, null);
select pg_temp.logout();
select is((select count(*) from public.customer_profiles where tenant_id = '00000000-0000-0000-0000-0000005400f0'), 0::bigint, 'an emptied profile is removed');
select ok(not has_function_privilege('anon', 'public.list_members(uuid,text,int,text,boolean,uuid,int,int)', 'execute') and not has_table_privilege('anon', 'public.customer_profiles', 'select'), 'no customer data without signing in');

select * from finish();
rollback;
