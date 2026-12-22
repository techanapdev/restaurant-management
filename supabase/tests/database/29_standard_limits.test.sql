-- pgTAP: invitation links live at most 7 days; payments only by a method the branch accepts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner@std.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'cashier@std.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('d0000000-0000-0000-0000-000000000001', 'Std', 'std-1', 'growth', '00000000-0000-0000-0000-0000000000d1');
-- Branch 1 accepts cash and card only; branch 2 never set a list (every method).
insert into public.branches (id, tenant_id, name, code, settings) values
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'B1', 'B1',
   '{"paymentMethods":["cash","card"]}'),
  ('d1000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'B2', 'B2', '{}');
-- A brand manager settles bills in both branches.
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d2', 'brand_manager', null);
insert into public.bills (id, tenant_id, branch_id, total) values
  ('d2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 200),
  ('d2000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 200);

-- Invitations
insert into public.tenant_invitations (id, tenant_id, email, role_key, expires_at)
values ('d3000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'a@std.test', 'owner', now() + interval '14 days');
select ok((select expires_at <= now() + interval '7 days' from public.tenant_invitations
            where id = 'd3000000-0000-0000-0000-000000000001'),
  'an owner invitation asked for 14 days is capped at 7');
insert into public.tenant_invitations (id, tenant_id, email, role_key)
values ('d3000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'b@std.test', 'cashier');
select ok((select expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days'
             from public.tenant_invitations where id = 'd3000000-0000-0000-0000-000000000002'),
  'a staff invitation defaults to 7 days');
insert into public.tenant_invitations (id, tenant_id, email, role_key, expires_at)
values ('d3000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', 'c@std.test', 'cashier', now() + interval '2 days');
select ok((select expires_at < now() + interval '3 days' from public.tenant_invitations
            where id = 'd3000000-0000-0000-0000-000000000003'),
  'a shorter expiry is kept');

-- Payments
select pg_temp.login('00000000-0000-0000-0000-0000000000d2');
select throws_ok(
  $$ select public.record_payment(gen_random_uuid(), 'd2000000-0000-0000-0000-000000000001', 'promptpay', 50) $$,
  'P0001', 'สาขานี้ไม่รับชำระด้วยวิธีนี้ ตั้งค่าได้ที่หน้านโยบายบิล',
  'a method the branch turned off is refused by the database');
select lives_ok(
  $$ select public.record_payment(gen_random_uuid(), 'd2000000-0000-0000-0000-000000000001', 'cash', 50) $$,
  'an accepted method is recorded');
select lives_ok(
  $$ select public.record_payment(gen_random_uuid(), 'd2000000-0000-0000-0000-000000000002', 'transfer', 50) $$,
  'a branch with no list accepts every method');
reset role;
select is((select count(*)::int from public.payments where bill_id = 'd2000000-0000-0000-0000-000000000001'), 1,
  'only the accepted payment was stored');

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select throws_ok(
  $$ insert into public.tenant_invitations (tenant_id, email, role_key)
     values ('d0000000-0000-0000-0000-000000000001', 'x@std.test', 'brand_manager') $$,
  '42501', null, 'even the owner cannot write invitations directly (only through invite_staff)');
reset role;

select * from finish();
rollback;
