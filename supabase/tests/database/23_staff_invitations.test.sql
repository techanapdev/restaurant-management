-- pgTAP: staff invitations by email, the staff overview, revoking invitations,
-- changing and removing roles. Managers stay inside their branches and below
-- their own rank; a shop always keeps its owner; accepting still works.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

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

-- a1 owner, a2 manager of branch A, a3 cashier at A, a4 invited later, a5 manager of branch B.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000023a1', 'owner23@shop.test'),
  ('00000000-0000-0000-0000-0000000023a2', 'manager-a23@shop.test'),
  ('00000000-0000-0000-0000-0000000023a3', 'cashier23@shop.test'),
  ('00000000-0000-0000-0000-0000000023a4', 'newcash23@shop.test'),
  ('00000000-0000-0000-0000-0000000023a5', 'manager-b23@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000023f0', 'ร้านยี่สิบสาม', 'shop-twenty-three', 'chain', '00000000-0000-0000-0000-0000000023a1');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000023b1', '00000000-0000-0000-0000-0000000023f0', 'สาขาเอ', 'A23'),
  ('00000000-0000-0000-0000-0000000023b2', '00000000-0000-0000-0000-0000000023f0', 'สาขาบี', 'B23');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000023f0', '00000000-0000-0000-0000-0000000023a2', 'branch_manager', '00000000-0000-0000-0000-0000000023b1'),
  ('00000000-0000-0000-0000-0000000023f0', '00000000-0000-0000-0000-0000000023a3', 'cashier', '00000000-0000-0000-0000-0000000023b1'),
  ('00000000-0000-0000-0000-0000000023f0', '00000000-0000-0000-0000-0000000023a5', 'branch_manager', '00000000-0000-0000-0000-0000000023b2');

create temp table t (k text primary key, v jsonb);
grant all on t to authenticated;

-- Owner ----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select lives_ok($$ insert into t values ('brand', public.invite_staff('00000000-0000-0000-0000-0000000023f0', ' Brand23@Shop.test ', 'brand_manager')) $$,
  'the owner invites a brand manager');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'other23@shop.test', 'owner') $$,
  'PT403', null, 'nobody invites an owner from the staff page');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'x23@shop.test', 'cashier') $$,
  'P0001', null, 'a branch role needs a branch');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'not-an-email', 'brand_manager') $$,
  'P0001', null, 'the email is checked');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'brand23@shop.test', 'brand_manager') $$,
  'PT409', null, 'one open invitation per email');
select pg_temp.logout();
select is((select email::text from public.tenant_invitations where token = (select (v->>'token')::uuid from t where k = 'brand')),
  'brand23@shop.test', 'the email is stored trimmed and in lower case');
select ok((select expires_at between now() + interval '6 days' and now() + interval '8 days' from public.tenant_invitations
            where token = (select (v->>'token')::uuid from t where k = 'brand')), 'and expires in 7 days');
select ok(exists (select 1 from public.audit_log where table_name = 'tenant_invitations' and action = 'insert'
                   and actor_user_id = '00000000-0000-0000-0000-0000000023a1'), 'the invitation is in the audit log');

-- Branch manager -------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select lives_ok($$ insert into t values ('cash', public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'newcash23@shop.test', 'cashier', '00000000-0000-0000-0000-0000000023b1')) $$,
  'a branch manager invites a cashier to their branch');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'y23@shop.test', 'cashier', '00000000-0000-0000-0000-0000000023b2') $$,
  'PT403', null, 'but not to another branch');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'y23@shop.test', 'branch_manager', '00000000-0000-0000-0000-0000000023b1') $$,
  'PT403', null, 'nor at their own rank');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'y23@shop.test', 'brand_manager') $$,
  'PT403', null, 'nor a brand-wide role');
select is((select jsonb_array_length(public.staff_overview('00000000-0000-0000-0000-0000000023f0') -> 'staff')), 2,
  'the manager sees the staff of their branch only');
select is((select jsonb_array_length(public.staff_overview('00000000-0000-0000-0000-0000000023f0') -> 'invitations')), 1,
  'and only their branch''s invitations');
select pg_temp.logout();

-- Cashier --------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a3');
select throws_ok($$ select public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'z23@shop.test', 'waiter', '00000000-0000-0000-0000-0000000023b1') $$,
  'PT403', null, 'a cashier cannot invite');
select throws_ok($$ select public.staff_overview('00000000-0000-0000-0000-0000000023f0') $$,
  'PT403', null, 'nor open the staff list');
select pg_temp.logout();

-- Owner sees everything ------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select is((select jsonb_array_length(public.staff_overview('00000000-0000-0000-0000-0000000023f0') -> 'staff')), 4,
  'the owner sees all staff');
select throws_ok(
  format('select public.remove_staff_role(%L)', (select id from public.role_assignments
          where tenant_id = '00000000-0000-0000-0000-0000000023f0' and role_key = 'owner' and ends_at is null)),
  'PT403', 'ร้านต้องมีเจ้าของอย่างน้อยหนึ่งคน', 'the last owner cannot be removed');
select pg_temp.logout();

-- Accepting a staff invitation still works ----------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a4');
select lives_ok(format('select public.accept_invitation(%L)', (select v->>'token' from t where k = 'cash')),
  'the invited cashier accepts');
select pg_temp.logout();
select is((select role_key from public.role_assignments where user_id = '00000000-0000-0000-0000-0000000023a4'
            and branch_id = '00000000-0000-0000-0000-0000000023b1' and ends_at is null), 'cashier',
  'and now works at branch A as a cashier');

-- Revoke ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
insert into t values ('waiter', public.invite_staff('00000000-0000-0000-0000-0000000023f0', 'waiter23@shop.test', 'waiter', '00000000-0000-0000-0000-0000000023b1'));
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000023a5');
select throws_ok(format('select public.revoke_staff_invitation(%L)', (select v->>'id' from t where k = 'waiter')),
  'PT404', null, 'another branch''s manager cannot revoke it');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select lives_ok(format('select public.revoke_staff_invitation(%L)', (select v->>'id' from t where k = 'waiter')),
  'the manager revokes their invitation');
select pg_temp.logout();
select is((select count(*)::int from public.tenant_invitations where id = (select (v->>'id')::uuid from t where k = 'waiter')), 0,
  'its link no longer works');

-- Change and remove roles ----------------------------------------------------
insert into t select 'a3', to_jsonb(id::text) from public.role_assignments
 where user_id = '00000000-0000-0000-0000-0000000023a3' and ends_at is null;
insert into t select 'a4', to_jsonb(id::text) from public.role_assignments
 where user_id = '00000000-0000-0000-0000-0000000023a4' and ends_at is null;
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select lives_ok(format('select public.change_staff_role(%L, %L, %L)', (select v #>> '{}' from t where k = 'a3'), 'waiter', '00000000-0000-0000-0000-0000000023b1'),
  'the manager makes the cashier a waiter');
select lives_ok(format('select public.remove_staff_role(%L)', (select v #>> '{}' from t where k = 'a4')),
  'and removes the new cashier');
select pg_temp.logout();
select is((select array_agg(role_key order by role_key) from public.role_assignments
            where user_id in ('00000000-0000-0000-0000-0000000023a3', '00000000-0000-0000-0000-0000000023a4') and ends_at is null),
  array['waiter'], 'one is a waiter now, the other has no role (history kept)');

select * from finish();
rollback;
