-- pgTAP: the QR a member shows at the counter works once, briefly, in their own shop, and
-- a coupon in it follows the same rules as a typed code.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.server() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000410a0', 'owner41@shop.test'), ('00000000-0000-0000-0000-0000000410a1', 'cashier41@shop.test'),
  ('00000000-0000-0000-0000-0000000410a2', 'other41@shop.test'), ('00000000-0000-0000-0000-0000000410a3', 'kitchen41@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000410f0', 'ร้านทดสอบ 41', 'shop-41', 'growth', '00000000-0000-0000-0000-0000000410a0'), ('00000000-0000-0000-0000-0000000410f1', 'ร้านอื่น 41', 'other-41', 'growth', '00000000-0000-0000-0000-0000000410a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000410b0', '00000000-0000-0000-0000-0000000410f0', 'หนึ่ง', 'ONE'), ('00000000-0000-0000-0000-0000000410b9', '00000000-0000-0000-0000-0000000410f1', 'อื่น', 'OTH');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410a1', 'cashier', '00000000-0000-0000-0000-0000000410b0'),
  ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410a3', 'kitchen', '00000000-0000-0000-0000-0000000410b0');
insert into public.customers (id, tenant_id, line_user_id, display_name, points, privacy_notice_version, privacy_consented_at) values
  ('00000000-0000-0000-0000-0000000410c1', '00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32), 'เอ', 100, '1', now()), ('00000000-0000-0000-0000-0000000410c2', '00000000-0000-0000-0000-0000000410f0', 'U'||repeat('b',32), 'บี', 0, '1', now());
insert into public.promotions (id, tenant_id, name, audience, kind, value, min_subtotal) values
  ('00000000-0000-0000-0000-0000000410d1', '00000000-0000-0000-0000-0000000410f0', 'ชาฟรี', 'coupon', 'amount', 45, 0), ('00000000-0000-0000-0000-0000000410d2', '00000000-0000-0000-0000-0000000410f0', 'ลดร้อย', 'coupon', 'amount', 100, 5000);
insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses) values
  ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410d1', 'CTEA0001', '00000000-0000-0000-0000-0000000410c1', 1), ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410d2', 'CBIG0001', '00000000-0000-0000-0000-0000000410c1', 1),
  ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410d1', 'CTHEIRS1', '00000000-0000-0000-0000-0000000410c2', 1);
insert into public.bills (id, tenant_id, branch_id, status, subtotal, total) values
  ('00000000-0000-0000-0000-0000000410e0', '00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410b0', 'open', 200, 200), ('00000000-0000-0000-0000-0000000410e9', '00000000-0000-0000-0000-0000000410f1', '00000000-0000-0000-0000-0000000410b9', 'open', 200, 200);
insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount) values ('00000000-0000-0000-0000-0000000410f0', '00000000-0000-0000-0000-0000000410e0', 'ข้าว', 1, 200, 200);

select ok(not has_function_privilege('authenticated', 'public.line_scan_code(uuid,text,text)', 'execute') and not has_function_privilege('anon', 'public.line_scan_code(uuid,text,text)', 'execute'), 'making a code is for the server');
select ok(not has_function_privilege('anon', 'public.scan_member_code(uuid,text)', 'execute'), 'scanning needs a sign-in');
select ok(not has_table_privilege('authenticated', 'public.member_scan_codes', 'select'), 'staff cannot list the codes');

create temp table v (k text primary key, code text);
grant all on v to authenticated, service_role;
select pg_temp.server();
select throws_ok($$ select public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('z',32)) $$, 'P0001', null, 'only members get a code');
select throws_ok($$ select public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32), 'CTHEIRS1') $$, 'P0001', null, 'not for another member''s coupon');
insert into v select 'old', public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32)) ->> 'code';
insert into v select 'me', public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32)) ->> 'code';
select matches((select code from v where k = 'me'), '^\d{8}$', 'eight digits');
select pg_temp.logout();
select is((select count(*) from public.member_scan_codes where customer_id = '00000000-0000-0000-0000-0000000410c1'), 1::bigint, 'a new code replaces the old one');

select pg_temp.login('00000000-0000-0000-0000-0000000410a3');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'me')) $$, 'PT404', null, 'the kitchen cannot scan');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000410a2');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e9', (select code from v where k = 'me')) $$, 'P0001', null, 'the code means nothing in another shop');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'me')) $$, 'PT404', null, 'nor can another shop touch this bill');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000410a1');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'old')) $$, 'P0001', null, 'the replaced code is dead');
select is(public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'me')) ->> 'member', 'เอ', 'the cashier scans the member');
select is((select customer_id from public.bills where id = '00000000-0000-0000-0000-0000000410e0'), '00000000-0000-0000-0000-0000000410c1'::uuid, 'the member is on the bill');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'me')) $$, 'P0001', null, 'it works once');
select pg_temp.logout();

-- A coupon in the QR.
select pg_temp.server();
insert into v select 'big', public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32), 'CBIG0001') ->> 'code';
select pg_temp.login('00000000-0000-0000-0000-0000000410a1');
insert into v select 'said', public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'big')) ->> 'problem';
select matches((select code from v where k = 'said'), 'ขั้นต่ำ', 'a bill under the minimum is refused with the reason');
select is((select customer_id from public.bills where id = '00000000-0000-0000-0000-0000000410e0'), '00000000-0000-0000-0000-0000000410c1'::uuid, 'and the member stays on the bill');
select is((select promotion_id from public.bills where id = '00000000-0000-0000-0000-0000000410e0'), null, 'without a promotion');
select pg_temp.server();
insert into v select 'tea', public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32), 'CTEA0001') ->> 'code';
select pg_temp.login('00000000-0000-0000-0000-0000000410a1');
select is((public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'tea')) ->> 'amount')::numeric, 45::numeric, 'a good coupon is applied');
select is((select total from public.bills where id = '00000000-0000-0000-0000-0000000410e0'), 155.00, 'and taken off the bill');
select pg_temp.logout();

-- Time runs out; a used coupon can't be shown.
select pg_temp.server();
insert into v select 'late', public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('b',32)) ->> 'code';
select pg_temp.logout();
update public.member_scan_codes set expires_at = now() - interval '1 second';
update public.promotion_codes set uses = 1 where code = 'CTEA0001';
select pg_temp.login('00000000-0000-0000-0000-0000000410a1');
select throws_ok($$ select public.scan_member_code('00000000-0000-0000-0000-0000000410e0', (select code from v where k = 'late')) $$, 'P0001', null, 'an expired code is refused');
select pg_temp.server();
select throws_ok($$ select public.line_scan_code('00000000-0000-0000-0000-0000000410f0', 'U'||repeat('a',32), 'CTEA0001') $$, 'P0001', null, 'a used coupon gets no QR');
select pg_temp.logout();
delete from public.customers where id = '00000000-0000-0000-0000-0000000410c2';
select is((select count(*) from public.member_scan_codes where customer_id = '00000000-0000-0000-0000-0000000410c2'), 0::bigint, 'erasing a member removes their code');
select * from finish();
rollback;
