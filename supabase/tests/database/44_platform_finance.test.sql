-- pgTAP: the platform's income figures count the right shops and are for platform admins only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Only this test's shops: everything else is closed inside this transaction.
update public.tenants set status = 'closed', managed_by = 'platform';
delete from public.subscription_payments;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000440a0', 'admin44@shop.test'), ('00000000-0000-0000-0000-0000000440a1', 'setup44@shop.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-0000000440a0', 'admin'), ('00000000-0000-0000-0000-0000000440a1', 'setup');
insert into public.partners (id, name, commission_rate) values ('00000000-0000-0000-0000-0000000440e0', 'พาร์ตเนอร์ 44', 0.2);
insert into public.plans (key, name, branch_quota, monthly_price, yearly_price) values ('t44', 'T44', 1, 100, 1000);
insert into public.tenants (id, name, slug, plan_key, status, managed_by, sold_by_partner_id, paid_until, trial_ends_at) values
  ('00000000-0000-0000-0000-0000000440f0', 'จ่ายอยู่', 'paying-44', 't44', 'active', 'platform', '00000000-0000-0000-0000-0000000440e0', now() + interval '10 days', null),
  ('00000000-0000-0000-0000-0000000440f1', 'ผ่อนผัน', 'grace-44', 't44', 'active', 'platform', null, now() - interval '2 days', null),
  ('00000000-0000-0000-0000-0000000440f2', 'หยุดจ่าย', 'lapsed-44', 't44', 'active', 'platform', null, now() - interval '20 days', null),
  ('00000000-0000-0000-0000-0000000440f3', 'ทดลอง', 'trial-44', 't44', 'trial', 'platform', null, null, now() + interval '5 days'),
  ('00000000-0000-0000-0000-0000000440f4', 'หมดทดลอง', 'ended-44', 't44', 'trial', 'platform', null, null, now() - interval '5 days'),
  ('00000000-0000-0000-0000-0000000440f5', 'ของพาร์ตเนอร์', 'theirs-44', 't44', 'active', 'partner', '00000000-0000-0000-0000-0000000440e0', null, null);
insert into public.subscription_payments (tenant_id, plan_key, amount, method, status, period_start, period_end, settled_at) values
  ('00000000-0000-0000-0000-0000000440f0', 't44', 100, 'card', 'successful', now(), now() + interval '1 month', now()),
  ('00000000-0000-0000-0000-0000000440f0', 't44', 100, 'card', 'successful', now(), now() + interval '1 month', now() - interval '3 months'),
  ('00000000-0000-0000-0000-0000000440f1', 't44', 100, 'card', 'successful', now(), now() + interval '1 month', now()),
  ('00000000-0000-0000-0000-0000000440f1', 't44', 100, 'card', 'failed', null, null, now());

select pg_temp.login('00000000-0000-0000-0000-0000000440a1');
select throws_ok($$select public.platform_finance()$$, '42501', null, 'the setup team sees no income');
select pg_temp.login('00000000-0000-0000-0000-0000000440a0');
create temp table f as select public.platform_finance() as j;
select is((select string_agg(s || (j #>> array['states', s, 'shops']), ' ' order by s) from f, unnest(array['paying', 'grace', 'lapsed', 'trial', 'trial_ended', 'partner']) s),
  'grace1 lapsed1 partner1 paying1 trial1 trial_ended1', 'each shop is in one state');
select is((select j -> 'plans' from f), '[{"plan": "T44", "shops": 2, "monthly": 200.00}]'::jsonb, 'recurring income: paying and in grace, not trials or partner-billed');
select is((select (j #>> '{received,5,amount}')::numeric from f), 200::numeric, 'received this month: successful payments only');
select is((select jsonb_array_length(j -> 'received') from f), 6, 'six months');
select is((select sum((d ->> 'manual')::numeric) from f, jsonb_array_elements(j -> 'firstDue') d), 200::numeric, 'due: the paying shop and the late one');
select is((select sum((d ->> 'trial')::numeric) from f, jsonb_array_elements(j -> 'firstDue') d), 100::numeric, 'a trial is kept apart');
select is((select j -> 'windows' -> 0 from f), '{"days": 30, "shops": 2, "amount": 200.00}'::jsonb, 'due within 30 days');
select is((select string_agg(u ->> 'name', ',') from f, jsonb_array_elements(j -> 'upcoming') u), 'ทดลอง,จ่ายอยู่', 'upcoming, soonest first');
select is((select string_agg(l ->> 'state', ',') from f, jsonb_array_elements(j -> 'late') l), 'lapsed,trial_ended,grace', 'late, longest first');
select is((select j ->> 'lapsed30' from f), '1', 'stopped paying within 30 days');
select is((select (p ->> 'earnedMonth')::numeric || '/' || (p ->> 'earnedTotal')::numeric || '/' || (p ->> 'billedByThem') from f, jsonb_array_elements(j -> 'partners') p where p ->> 'name' = 'พาร์ตเนอร์ 44'),
  '20.00/40.00/1', 'commission on what we collected from the shops they sold');
reset role;
select * from finish();
rollback;
