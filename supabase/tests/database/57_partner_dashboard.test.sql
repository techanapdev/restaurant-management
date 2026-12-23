-- pgTAP: a partner sees its own shops and rounds; the shop's owner, other partners and we do not.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);
create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000570' || p)::uuid $$;
create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.shop(p text) returns jsonb language sql stable as $$
  select s from jsonb_array_elements(public.partner_dashboard() #> '{partners,0,shops}') s where s ->> 'id' = pg_temp.u(p)::text $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- b0 partner e0; c0 partner e1; d0 owns f0; a0 admin; f1 e0's without an owner; f2 sold by e0, now ours.
insert into auth.users (id, email) select pg_temp.u(x), x || '-57@shop.test' from unnest(array['a0','b0','c0','d0']) x;
insert into public.platform_staff (user_id, role) values (pg_temp.u('a0'), 'admin');
insert into public.partners (id, name, commission_rate) values (pg_temp.u('e0'), 'พาร์ตเนอร์ 57', 0.2), (pg_temp.u('e1'), 'อื่น 57', 0);
insert into public.partner_members (partner_id, user_id) values (pg_temp.u('e0'), pg_temp.u('b0')), (pg_temp.u('e1'), pg_temp.u('c0'));
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by, branch_quota_override) values
  (pg_temp.u('f0'), 'หนึ่ง 57', 'one-57', 'growth', pg_temp.u('d0'), pg_temp.u('e0'), 'partner', 1),
  (pg_temp.u('f1'), 'สอง 57', 'two-57', 'growth', null, pg_temp.u('e0'), 'partner', null),
  (pg_temp.u('f2'), 'สาม 57', 'three-57', 'growth', null, pg_temp.u('e0'), 'platform', null);
insert into public.branches (id, tenant_id, name, code) values (pg_temp.u('70'), pg_temp.u('f0'), 'หนึ่ง', 'ONE');
insert into public.subscription_payments (tenant_id, plan_key, amount, method, status, period_start, period_end, settled_at)
values (pg_temp.u('f2'), 'growth', 1000, 'card', 'successful', now(), now() + interval '1 month', now()),
       (pg_temp.u('f2'), 'growth', 500, 'card', 'successful', now() - interval '3 months', now() - interval '2 months', now() - interval '3 months');

select pg_temp.login('b0');
select is(jsonb_array_length(public.partner_dashboard() -> 'partners'), 1, 'only my partner');
select is(jsonb_array_length(public.partner_dashboard() #> '{partners,0,shops}'), 2, 'the shops it looks after, not the one we took over');
select is((public.partner_dashboard() #>> '{partners,0,commission,month}')::numeric, 200.00, 'commission this month');
select is((public.partner_dashboard() #>> '{partners,0,commission,total}')::numeric, 300.00, 'and in all');
select is(pg_temp.shop('f0') ->> 'branchQuota', '1', 'the shop''s own quota');
select is(pg_temp.shop('f1') ->> 'ownerJoined', 'false', 'an owner still to join');
select is(pg_temp.shop('f0') -> 'billing', 'null'::jsonb, 'no round yet');
select throws_ok($$ select public.partner_payment_received(pg_temp.u('f0'), current_date) $$, 'P0001', null, 'nothing to receive before that');
select throws_ok($$ select public.set_partner_billing(pg_temp.u('f0'), 'weekly', 1, current_date) $$, '23514', null, 'monthly or yearly');
select throws_ok($$ select public.set_partner_billing(pg_temp.u('f0'), 'monthly', 0, current_date) $$, '23514', null, 'a fee is more than zero');
select throws_ok($$ select public.set_partner_billing(pg_temp.u('f2'), 'monthly', 1, current_date) $$, 'PT404', null, 'not a shop that pays us');
select throws_ok($$ insert into public.partner_billing (tenant_id, partner_id, cycle, fee, due_on, due_day) values (pg_temp.u('f1'), pg_temp.u('e0'), 'monthly', 1, current_date, 1) $$,
  '42501', null, 'only through the functions');
select pg_temp.logout();

-- Month ends, on fixed dates.
insert into public.partner_billing (tenant_id, partner_id, cycle, fee, due_on, due_day) values (pg_temp.u('f0'), pg_temp.u('e0'), 'monthly', 900, '2027-01-31', 31);
select pg_temp.login('b0');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-01-31'), '2027-02-28'::date, '31 January, then the end of February');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-01-31'), '2027-02-28'::date, 'pressing twice moves it once');
select public.set_partner_billing(pg_temp.u('f0'), 'monthly', 950, '2027-02-28');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-02-28'), '2027-03-31'::date, 'a new fee keeps the agreed day');
select public.set_partner_billing(pg_temp.u('f0'), 'yearly', 9000, '2027-03-15');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-03-15'), '2028-03-15'::date, 'a year on, on the new day');
select is(pg_temp.shop('f0') #>> '{billing,fee}', '9000.00', 'shown with the shop');
select pg_temp.logout();

select pg_temp.login('c0');
select throws_ok($$ select public.set_partner_billing(pg_temp.u('f0'), 'monthly', 1, current_date) $$, 'PT404', null, 'another partner changes nothing');
select is((select count(*)::int from public.partner_billing), 0, 'and reads nothing');
select pg_temp.logout();
select pg_temp.login('d0');
select is((select count(*)::int from public.partner_billing), 0, 'nor does the shop''s owner');
select is(public.partner_dashboard() -> 'partners', '[]'::jsonb, 'who has no partner page');
select throws_ok($$ select public.partner_payment_received(pg_temp.u('f0'), '2028-03-15') $$, 'PT404', null, 'and marks nothing paid');
select pg_temp.logout();

select pg_temp.login('a0');
select public.take_over_tenant(pg_temp.u('f0'));
select pg_temp.logout();
select pg_temp.login('b0');
select is(pg_temp.shop('f0'), null, 'a shop we take over leaves the page');
select pg_temp.logout();
update public.partners set active = false where id = pg_temp.u('e0');
select pg_temp.login('b0');
select is(public.partner_dashboard() -> 'partners', '[]'::jsonb, 'a suspended partner sees nothing');
select pg_temp.logout();
select * from finish();
rollback;
