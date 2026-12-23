-- pgTAP: dashboard read models respect tenant/branch scope.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@t.test'),
  ('00000000-0000-0000-0000-000000000002', 'owner@t.test'),
  ('00000000-0000-0000-0000-000000000003', 'mgr@t.test'),
  ('00000000-0000-0000-0000-000000000004', 'cashier@t.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-000000000001', 'admin');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'T', 'tt-1', 'growth', '00000000-0000-0000-0000-000000000002');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'branch_manager', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'cashier', '20000000-0000-0000-0000-000000000001');
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at) values
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 100, now()),
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'paid', 250, now());

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((public.branch_today('20000000-0000-0000-0000-000000000001') ->> 'sales')::numeric, 100::numeric,
  'manager sees own branch sales');
select is(public.branch_today('20000000-0000-0000-0000-000000000002'), null,
  'manager sees nothing from another branch');
select throws_ok($$ select public.platform_overview() $$, '42501', null, 'platform overview is admin-only');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.bills), 1, 'a cashier still reads the branch''s bills, to take payment');
select is(public.branch_today('20000000-0000-0000-0000-000000000001'), null, 'but gets no sales summary of the branch');
select is(public.brand_overview('10000000-0000-0000-0000-000000000001') -> 'branches', '[]'::jsonb, 'nor of the shop');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000002');
select is((select sum((b ->> 'sales_today')::numeric) from jsonb_array_elements(
           public.brand_overview('10000000-0000-0000-0000-000000000001') -> 'branches') b),
  350::numeric, 'owner sees every branch');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000001');
select ok((public.platform_overview() ->> 'branches_active')::int >= 2, 'admin gets the platform overview');
reset role;

select * from finish();
rollback;
