-- pgTAP: devices registered to a branch, PIN staff added by managers, and
-- PIN checks (device secret, lockout) usable only by the server.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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
  ('00000000-0000-0000-0000-00000000009a', 'owner9@shop.test'),
  ('00000000-0000-0000-0000-00000000009b', 'manager9@shop.test'),
  ('00000000-0000-0000-0000-00000000009c', 'pin-00000000-0000-0000-0000-00000000009c@pin.local'),
  ('00000000-0000-0000-0000-00000000009d', 'real-person@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000009f0', 'ร้านเก้า', 'shop-nine', 'starter', '00000000-0000-0000-0000-00000000009a');
insert into public.branches (id, tenant_id, name, code)
values ('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-0000000009f0', 'สาขาเก้า', 'NINE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000009f0', '00000000-0000-0000-0000-00000000009b', 'branch_manager', '00000000-0000-0000-0000-0000000009b0');
update public.profiles set display_name = 'น้องแป้ง' where user_id = '00000000-0000-0000-0000-00000000009c';

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, service_role;
-- sha256('device-secret')
create temp view secret as select encode(extensions.digest('device-secret', 'sha256'), 'hex') as h;
grant select on secret to authenticated, service_role;

select pg_temp.login('00000000-0000-0000-0000-00000000009b');
select lives_ok($$ insert into ids values ('device', public.register_pos_device('00000000-0000-0000-0000-0000000009b0', 'iPad หน้าร้าน', (select h from secret))) $$,
  'the branch manager registers a device');
select throws_ok($$ select public.add_pin_staff('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-00000000009c', 'cashier', '40712') $$,
  'P0001', 'PIN ต้องเป็นตัวเลข 6 หลัก', 'a PIN is six digits, not five');
select throws_ok($$ select public.add_pin_staff('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-00000000009c', 'cashier', '123456') $$,
  'P0001', null, 'a PIN in a straight run is refused');
select throws_ok($$ select public.add_pin_staff('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-00000000009c', 'branch_manager', '407126') $$,
  'PT403', null, 'a manager cannot give their own rank');
select throws_ok($$ select public.add_pin_staff('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-00000000009d', 'cashier', '407126') $$,
  'P0001', null, 'a PIN is never attached to a real person''s login');
select lives_ok($$ select public.add_pin_staff('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-00000000009c', 'cashier', '407126') $$,
  'the manager adds a cashier with a PIN');
select is((select jsonb_array_length(public.branch_pos_access('00000000-0000-0000-0000-0000000009b0') -> 'staff')), 1,
  'and sees them in the branch list');
select ok(not has_function_privilege('authenticated', 'public.pos_pin_check(uuid,text,uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.pos_pin_check(uuid,text,uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.pos_device_staff(uuid,text)', 'execute'),
  'browsers (signed in or not) cannot check PINs directly');
select pg_temp.logout();

set local role service_role;
select is((public.pos_device_staff((select v from ids where k = 'device'), (select h from secret)) #>> '{staff,0,name}'), 'น้องแป้ง',
  'a registered device lists its branch''s PIN staff');
select throws_ok($$ select public.pos_device_staff((select v from ids where k = 'device'), repeat('0', 64)) $$,
  'PT403', null, 'a wrong device secret gets nothing');
select is((public.pos_pin_check((select v from ids where k = 'device'), (select h from secret), '00000000-0000-0000-0000-00000000009c', '407126') ->> 'email'),
  'pin-00000000-0000-0000-0000-00000000009c@pin.local', 'the right PIN opens the account');
select is((public.pos_pin_check((select v from ids where k = 'device'), (select h from secret), '00000000-0000-0000-0000-00000000009c', '000000') ->> 'ok'),
  'false', 'a wrong PIN does not');
select pos_pin_check((select v from ids where k = 'device'), (select h from secret), '00000000-0000-0000-0000-00000000009c', '111111') from generate_series(1, 4);
select throws_like($$ select public.pos_pin_check((select v from ids where k = 'device'), (select h from secret), '00000000-0000-0000-0000-00000000009c', '407126') $$,
  '%ใส่ PIN ผิดหลายครั้ง%', 'five wrong PINs lock the account, even for the right PIN');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000009b');
select lives_ok($$ select public.reset_staff_pin('00000000-0000-0000-0000-00000000009c', '582639') $$, 'the manager resets the PIN (and unlocks)');
select lives_ok($$ select public.revoke_pos_device((select v from ids where k = 'device')) $$, 'and can revoke the device');
select pg_temp.logout();

set local role service_role;
select throws_ok($$ select public.pos_pin_check((select v from ids where k = 'device'), (select h from secret), '00000000-0000-0000-0000-00000000009c', '582639') $$,
  'PT403', null, 'a revoked device cannot sign anyone in');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000009b');
select lives_ok($$ select public.remove_pin_staff('00000000-0000-0000-0000-00000000009c') $$, 'the manager removes the PIN staff member');
select pg_temp.logout();
select is((select count(*)::int from public.role_assignments where user_id = '00000000-0000-0000-0000-00000000009c' and (ends_at is null or ends_at > now())),
  0, 'their role has ended');

select * from finish();
rollback;
