-- pgTAP: storage rules for menu photos and staff photos; customers from LINE.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@i.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@i.test'),
  ('00000000-0000-0000-0000-000000000003', 'manager@i.test'),
  ('00000000-0000-0000-0000-000000000009', 'stranger@i.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('10000000-0000-0000-0000-000000000001', 'I', 'ii-1', 'growth', '00000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', 'J', 'jj-1', 'growth', '00000000-0000-0000-0000-000000000009');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner', null),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'branch_manager', '20000000-0000-0000-0000-000000000001');
insert into public.menu_items (id, tenant_id, name, price) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'ข้าว', 50);

-- Menu photos
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into storage.objects (bucket_id, name) values
  ('menu-images', '10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000001/a.webp') $$, 'owner uploads menu photos');
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('menu-images', '10000000-0000-0000-0000-000000000002/x/a.webp') $$, '42501', null, 'not into another brand''s folder');
select lives_ok($$ update public.menu_items set image_path = '10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000001/a.webp'
  where id = '40000000-0000-0000-0000-000000000001' $$, 'owner sets the photo path');
select throws_ok($$ update public.menu_items set image_path = '10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000001/a.webp'
  where id = '40000000-0000-0000-0000-000000000001' $$, '23514', null, 'the path must be in the item''s own folder');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('menu-images', '10000000-0000-0000-0000-000000000001/40000000-0000-0000-0000-000000000001/b.webp') $$, '42501', null, 'waiters cannot upload menu photos');

-- Staff photos
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-000000000002/me.webp') $$,
  'staff upload their own photo');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-000000000003/x.webp') $$,
  '42501', null, 'not someone else''s');
select lives_ok($$ update public.profiles set avatar_path = '00000000-0000-0000-0000-000000000002/me.webp'
  where user_id = '00000000-0000-0000-0000-000000000002' $$, 'and set it on their profile');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 1, 'the manager sees staff photos');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000009');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0, 'strangers do not');
reset role;

-- Customers
-- (Checked as a privilege: calling a function without EXECUTE inside pgTAP's
-- exception handler crashes this local Postgres build.)
select ok(not has_function_privilege('authenticated', 'public.upsert_line_customer(uuid, text, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.upsert_line_customer(uuid, text, text, text)', 'execute'),
  'staff and anonymous callers cannot create LINE customers directly');
set local role service_role;
select lives_ok($$ select public.upsert_line_customer('10000000-0000-0000-0000-000000000001', 'U' || repeat('a', 32), 'คุณเอ',
  'https://profile.line-scdn.net/0h_abc') $$, 'the server records a verified LINE customer');
select throws_ok($$ select public.upsert_line_customer('10000000-0000-0000-0000-000000000001', 'U' || repeat('b', 32), 'x',
  'https://evil.example/pixel.gif') $$, '23514', null, 'pictures only from LINE''s CDN');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((select display_name || '|' || picture_url from public.customers), 'คุณเอ|https://profile.line-scdn.net/0h_abc',
  'members are visible with member.read');
reset role;

select * from finish();
rollback;
