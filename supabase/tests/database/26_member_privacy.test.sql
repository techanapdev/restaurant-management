-- pgTAP: member privacy (PDPA). Signing up needs consent; owners can export
-- and erase one member; erasing keeps bills but drops the person; cashiers
-- and other brands cannot do either.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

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
  ('00000000-0000-0000-0000-0000000026a1', 'owner26@shop.test'),
  ('00000000-0000-0000-0000-0000000026c1', 'cashier26@shop.test'),
  ('00000000-0000-0000-0000-0000000026b1', 'other26@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000026f0', 'ร้านยี่สิบหก', 'shop-twentysix', 'growth', '00000000-0000-0000-0000-0000000026a1'),
  ('00000000-0000-0000-0000-0000000026f9', 'ร้านอื่น', 'shop-other-26', 'growth', '00000000-0000-0000-0000-0000000026b1');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000026b0', '00000000-0000-0000-0000-0000000026f0', 'สาขาหนึ่ง', 'S26');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000026f0', '00000000-0000-0000-0000-0000000026c1', 'cashier', '00000000-0000-0000-0000-0000000026b0');

-- Sign-up at the counter
select pg_temp.login('00000000-0000-0000-0000-0000000026c1');
select throws_ok($$ select public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0811111111', 'คุณเอ') $$,
  'P0001', null, 'signing up without consent is refused');
select throws_ok($$ select public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0811111111', 'คุณเอ', 'not valid!') $$,
  'P0001', null, 'a made-up notice version is refused');
select is(public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0811111111'), null,
  'nothing was added by the refused sign-ups');
select isnt(public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0811111111', 'คุณเอ', '2026-12', true), null,
  'with consent the cashier adds the member');
select isnt(public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0822222222', 'คุณบี', '2026-12', false), null,
  'marketing consent is optional');
select is(public.member_by_phone('00000000-0000-0000-0000-0000000026f0', '0811111111') ->> 'name', 'คุณเอ',
  'looking up needs no consent');
select pg_temp.logout();

create temp table m as
  select (select id from public.customers where phone = '0811111111' and tenant_id = '00000000-0000-0000-0000-0000000026f0') as a,
         (select id from public.customers where phone = '0822222222' and tenant_id = '00000000-0000-0000-0000-0000000026f0') as b;
grant select on m to authenticated;

select is((select privacy_notice_version || '|' || (privacy_consented_at is not null) || '|' || (marketing_consent_at is not null)
             from public.customers where id = (select a from m)), '2026-12|true|true',
  'consent, notice version and marketing consent are recorded');
select is((select marketing_consent_at from public.customers where id = (select b from m)), null,
  'no marketing consent when the customer said no');

-- LINE sign-up
select ok(not has_function_privilege('authenticated', 'public.upsert_line_customer(uuid, text, text, text, text, boolean)', 'execute')
          and not has_function_privilege('anon', 'public.upsert_line_customer(uuid, text, text, text, text, boolean)', 'execute'),
  'only the server records LINE consent');
set local role service_role;
select lives_ok($$ select public.upsert_line_customer('00000000-0000-0000-0000-0000000026f0', 'U' || repeat('c', 32), 'คุณซี',
  null, '2026-12', false) $$, 'a LINE sign-up can carry consent');
select lives_ok($$ select public.upsert_line_customer('00000000-0000-0000-0000-0000000026f0', 'U' || repeat('d', 32), 'คุณดี') $$,
  'the old LINE call still works');
reset role;
select is((select string_agg(coalesce(privacy_notice_version, '-'), ',' order by line_user_id) from public.customers
            where tenant_id = '00000000-0000-0000-0000-0000000026f0' and line_user_id is not null), '2026-12,-',
  'LINE consent is recorded only when given');

-- History: one paid bill and ledger row per member, plus another guest's bill.
insert into public.bills (id, tenant_id, branch_id, status, total, customer_id, points_earned) values
  ('00000000-0000-0000-0000-0000000026e1', '00000000-0000-0000-0000-0000000026f0', '00000000-0000-0000-0000-0000000026b0', 'paid', 250, (select a from m), 10),
  ('00000000-0000-0000-0000-0000000026e2', '00000000-0000-0000-0000-0000000026f0', '00000000-0000-0000-0000-0000000026b0', 'paid', 100, (select b from m), 4),
  ('00000000-0000-0000-0000-0000000026e3', '00000000-0000-0000-0000-0000000026f0', '00000000-0000-0000-0000-0000000026b0', 'paid', 80, null, 0);
insert into public.points_ledger (tenant_id, customer_id, bill_id, delta, kind) values
  ('00000000-0000-0000-0000-0000000026f0', (select a from m), '00000000-0000-0000-0000-0000000026e1', 10, 'earn'),
  ('00000000-0000-0000-0000-0000000026f0', (select b from m), '00000000-0000-0000-0000-0000000026e2', 4, 'earn');

-- Cashiers and other brands cannot export or erase.
select pg_temp.login('00000000-0000-0000-0000-0000000026c1');
select throws_ok($$ select public.export_member((select a from m)) $$, 'PT404', null, 'a cashier cannot export a member');
select throws_ok($$ select public.erase_member((select a from m)) $$, 'PT404', null, 'a cashier cannot erase a member');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000026b1');
select throws_ok($$ select public.export_member((select a from m)) $$, 'PT404', null, 'another brand cannot export');
select throws_ok($$ select public.erase_member((select a from m)) $$, 'PT404', null, 'another brand cannot erase');
select pg_temp.logout();

-- Export: only that member.
select pg_temp.login('00000000-0000-0000-0000-0000000026a1');
create temp table x as select public.export_member((select a from m)) as j;
select is((select j -> 'member' ->> 'phone' from x), '0811111111', 'the export holds the member''s profile');
select is((select string_agg(e ->> 'id', ',') from x, jsonb_array_elements(j -> 'bills') e),
  '00000000-0000-0000-0000-0000000026e1', 'and only their own bills');
select is((select jsonb_array_length(j -> 'pointsLedger') from x), 1, 'and only their own points history');
select is((select j -> 'consent' ->> 'privacyNoticeVersion' from x), '2026-12', 'and the consent they gave');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where action = 'member_export' and row_id = (select a from m)::text
             and actor_user_id = '00000000-0000-0000-0000-0000000026a1'), 1, 'the export is in the audit log');

-- Erase: refused while the member is on an open bill.
insert into public.bills (id, tenant_id, branch_id, status, customer_id) values
  ('00000000-0000-0000-0000-0000000026e4', '00000000-0000-0000-0000-0000000026f0', '00000000-0000-0000-0000-0000000026b0', 'open', (select a from m));
select pg_temp.login('00000000-0000-0000-0000-0000000026a1');
select throws_ok($$ select public.erase_member((select a from m)) $$, 'P0001', null, 'not while the member is on an open bill');
select pg_temp.logout();
update public.bills set customer_id = null where id = '00000000-0000-0000-0000-0000000026e4';

select pg_temp.login('00000000-0000-0000-0000-0000000026a1');
select is(public.erase_member((select a from m)) ->> 'billsUnlinked', '1', 'the owner erases the member');
select pg_temp.logout();
select is((select count(*)::int from public.customers where id = (select a from m)), 0, 'the member is gone');
select is((select (customer_id is null, total)::text from public.bills where id = '00000000-0000-0000-0000-0000000026e1'),
  '(t,250.00)', 'their bill stays, without the link');
select is((select count(*)::int from public.points_ledger where customer_id in (select a from m)), 0,
  'their points history is removed');
select is((select count(*)::int from public.audit_log where row_id = (select a from m)::text
             and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~ '0811111111|คุณเอ'), 0,
  'no name or phone is left in the audit log');
select is((select (b.customer_id = m.b) from public.bills b, m where b.id = '00000000-0000-0000-0000-0000000026e2'), true,
  'other members are untouched');
select is((select count(*)::int from public.audit_log where action = 'member_erase' and row_id = (select a from m)::text), 1,
  'the erasure is in the audit log');

-- Public notice page: anyone can read the shop's name, nothing else.
set local role anon;
select is(public.privacy_notice_info('shop-twentysix') ->> 'name', 'ร้านยี่สิบหก', 'anyone can open the shop''s privacy notice');
select is(public.privacy_notice_info('no-such-shop'), null, 'unknown shops show nothing');
reset role;

select * from finish();
rollback;
