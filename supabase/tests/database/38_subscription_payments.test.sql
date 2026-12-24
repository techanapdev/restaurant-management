-- pgTAP: paying for a plan. The price comes from the plan, only the provider's answer (through
-- the server) settles a payment, a month never starts twice, and a trial that ended unpaid can
-- finish open parties but not start new ones; a missed month locks after 7 days.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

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

-- A plan with one price for the whole shop and room for one branch.
update public.plans set per_branch = false, branch_quota = 1 where key = 'starter';
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000380a0', 'owner38@shop.test'),
  ('00000000-0000-0000-0000-0000000380c0', 'cashier38@shop.test'),
  ('00000000-0000-0000-0000-0000000380a2', 'other38@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status, self_signup, trial_ends_at) values
  ('00000000-0000-0000-0000-0000000380f0', 'ร้านทดสอบ 38', 'shop-thirtyeight', 'growth', '00000000-0000-0000-0000-0000000380a0', 'trial', true, now() + interval '3 days'),
  ('00000000-0000-0000-0000-0000000380f1', 'ร้านอื่น 38', 'other-thirtyeight', 'growth', '00000000-0000-0000-0000-0000000380a2', 'trial', false, null);
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000380b0', '00000000-0000-0000-0000-0000000380f0', 'สาขาหนึ่ง', 'ONE'),
  ('00000000-0000-0000-0000-0000000380b2', '00000000-0000-0000-0000-0000000380f0', 'สาขาสอง', 'TWO'),
  ('00000000-0000-0000-0000-0000000380b1', '00000000-0000-0000-0000-0000000380f1', 'สาขาอื่น', 'ONE');
insert into public.dining_tables (id, tenant_id, branch_id, label) values
  ('00000000-0000-0000-0000-0000000380d1', '00000000-0000-0000-0000-0000000380f0', '00000000-0000-0000-0000-0000000380b0', 'A1'),
  ('00000000-0000-0000-0000-0000000380d2', '00000000-0000-0000-0000-0000000380f0', '00000000-0000-0000-0000-0000000380b0', 'A2'),
  ('00000000-0000-0000-0000-0000000380d3', '00000000-0000-0000-0000-0000000380f1', '00000000-0000-0000-0000-0000000380b1', 'A1');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000380f0', '00000000-0000-0000-0000-0000000380c0', 'cashier', '00000000-0000-0000-0000-0000000380b0');
insert into public.menu_items (id, tenant_id, name, price) values ('00000000-0000-0000-0000-0000000380e1', '00000000-0000-0000-0000-0000000380f0', 'ข้าวมันไก่', 100);

create temp table v (k text primary key, id uuid, j jsonb);
grant all on v to authenticated;

create function pg_temp.takeaway(p_session uuid default null) returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000380f0', 'branch_id', '00000000-0000-0000-0000-0000000380b0',
      'channel', case when p_session is null then 'takeaway' else 'dine_in' end, 'session_id', p_session, 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000380e1', 'name', 'x', 'qty', 1, 'unit_price', 1)))));
  return o;
end $$;

-- During the trial everything works.
select pg_temp.login('00000000-0000-0000-0000-0000000380c0');
insert into v (k, id) select 'open', public.open_table_session('00000000-0000-0000-0000-0000000380b0', array['00000000-0000-0000-0000-0000000380d1']::uuid[], 2, 0);
select ok((select id from v where k = 'open') is not null, 'a table opens during the trial');
select throws_ok($$ select public.start_subscription_payment('00000000-0000-0000-0000-0000000380f0', 'growth', 'card') $$, 'PT404', null, 'a cashier can''t pay for the shop');
select pg_temp.logout();

-- The trial ends.
update public.tenants set trial_ends_at = now() - interval '1 minute' where id = '00000000-0000-0000-0000-0000000380f0';
select pg_temp.login('00000000-0000-0000-0000-0000000380c0');
select throws_ok($$ select public.open_table_session('00000000-0000-0000-0000-0000000380b0', array['00000000-0000-0000-0000-0000000380d2']::uuid[], 2, 0) $$, 'P0001', null, 'no new table after the trial');
select throws_ok($$ select pg_temp.takeaway() $$, 'P0001', null, 'no new counter bill either');
select lives_ok($$ select pg_temp.takeaway((select id from v where k = 'open')) $$, 'a party already seated can still order');
select lives_ok($$ insert into v (k, id) select 'bill', public.prepare_session_bill((select id from v where k = 'open')) $$, 'and get its bill');
select lives_ok($$ select public.record_payment(gen_random_uuid(), (select id from v where k = 'bill'), 'cash', (select total from public.bills where id = (select id from v where k = 'bill'))) $$, 'and pay it');
select is((select count(*)::int from public.menu_items where tenant_id = '00000000-0000-0000-0000-0000000380f0'), 1, 'data can still be seen');
select pg_temp.logout();

-- A shop our team set up has no end date and never locks.
select pg_temp.login('00000000-0000-0000-0000-0000000380a2');
select lives_ok($$ select public.open_table_session('00000000-0000-0000-0000-0000000380b1', array['00000000-0000-0000-0000-0000000380d3']::uuid[], 2, 0) $$, 'a shop without a trial end is not locked');
select throws_ok($$ select public.start_subscription_payment('00000000-0000-0000-0000-0000000380f0', 'growth', 'card') $$, 'PT404', null, 'another owner can''t pay for this shop');
select pg_temp.logout();

-- Starting a payment.
select pg_temp.login('00000000-0000-0000-0000-0000000380a0');
select throws_ok($$ select public.start_subscription_payment('00000000-0000-0000-0000-0000000380f0', 'starter', 'card') $$, 'P0001', null, 'two branches do not fit a one-branch plan');
select throws_ok($$ select public.start_subscription_payment('00000000-0000-0000-0000-0000000380f0', 'growth', 'cash') $$, 'P0001', null, 'unknown method');
insert into v (k, j) select 'pay', public.start_subscription_payment('00000000-0000-0000-0000-0000000380f0', 'growth', 'promptpay');
update v set id = (j ->> 'id')::uuid where k = 'pay';
select is((select (j ->> 'amount')::numeric from v where k = 'pay'), (select monthly_price from public.plans where key = 'growth'), 'the price is the plan''s');
select throws_ok($$ update public.subscription_payments set status = 'successful' $$, '42501', null, 'an owner can''t mark it paid');
select throws_ok($$ update public.tenants set paid_until = now() + interval '9 years' $$, '42501', null, 'nor extend the shop');
select ok(not has_function_privilege('authenticated', 'public.settle_subscription_payment(uuid, text, text, numeric, text)', 'execute'), 'settling is for the server');
select ok(not has_function_privilege('authenticated', 'public.due_subscription_renewals(int)', 'execute'), 'so is renewing');
select ok(not has_function_privilege('authenticated', 'public.attach_subscription_charge(uuid, text)', 'execute'), 'and attaching a charge');
select ok(not has_function_privilege('authenticated', 'public.save_subscription_card(uuid, text, text, text)', 'execute'), 'and saving a card');
select ok(not has_function_privilege('anon', 'public.start_subscription_payment(uuid, text, text, text, numeric)', 'execute'), 'paying needs sign-in');
select pg_temp.logout();

-- Settling.
select public.attach_subscription_charge((select id from v where k = 'pay'), 'chrg_test_one11');
select throws_ok($$ select public.attach_subscription_charge((select id from v where k = 'pay'), 'chrg_test_two22') $$, '23505', null, 'one charge per payment');
select throws_ok($$ select public.settle_subscription_payment((select id from v where k = 'pay'), 'chrg_test_two22', 'successful', 1490) $$, '22023', null, 'another charge can''t settle it');
select throws_ok($$ select public.settle_subscription_payment((select id from v where k = 'pay'), 'chrg_test_one11', 'successful', 1) $$, '22023', null, 'nor a smaller amount');
select is(public.settle_subscription_payment((select id from v where k = 'pay'), 'chrg_test_one11', 'successful', 1490), 'successful', 'the right charge does');
select is((select (status, paid_until = now() + interval '1 month')::text from public.tenants where id = '00000000-0000-0000-0000-0000000380f0'), '(active,t)', 'the shop is active for a month');
select is(public.settle_subscription_payment((select id from v where k = 'pay'), 'chrg_test_one11', 'successful', 1490), 'successful', 'a repeated webhook is fine');
select ok((select paid_until = now() + interval '1 month' from public.tenants where id = '00000000-0000-0000-0000-0000000380f0'), 'and adds no second month');
select is((select count(*)::int from public.notifications where tenant_id = '00000000-0000-0000-0000-0000000380f0' and kind = 'subscription_paid'), 1, 'the owner is told once');
select pg_temp.login('00000000-0000-0000-0000-0000000380c0');
select lives_ok($$ select public.open_table_session('00000000-0000-0000-0000-0000000380b0', array['00000000-0000-0000-0000-0000000380d2']::uuid[], 2, 0) $$, 'tables open again');
select is((select count(*)::int from public.subscription_payments), 0, 'a cashier doesn''t see the payments');
select pg_temp.logout();

-- A month that ends unpaid: 7 days' grace, then locked.
update public.tenants set paid_until = now() - interval '6 days 23 hours' where id = '00000000-0000-0000-0000-0000000380f0';
select pg_temp.login('00000000-0000-0000-0000-0000000380c0');
select lives_ok($$ select pg_temp.takeaway() $$, 'bills open during the grace days');
select pg_temp.logout();
update public.tenants set paid_until = now() - interval '7 days 1 hour' where id = '00000000-0000-0000-0000-0000000380f0';
select pg_temp.login('00000000-0000-0000-0000-0000000380c0');
select throws_ok($$ select pg_temp.takeaway() $$, 'P0001', null, 'and not after them');
select pg_temp.logout();
insert into public.subscription_payments (id, tenant_id, plan_key, amount, method, charge_id) values
  ('00000000-0000-0000-0000-0000000380e8', '00000000-0000-0000-0000-0000000380f0', 'growth', 1490, 'card', 'chrg_test_late1'),
  ('00000000-0000-0000-0000-0000000380e9', '00000000-0000-0000-0000-0000000380f0', 'growth', 1490, 'card', 'chrg_test_late2');
select public.settle_subscription_payment('00000000-0000-0000-0000-0000000380e8', 'chrg_test_late1', 'successful', 1490);
select ok((select paid_until = now() + interval '1 month' from public.tenants where id = '00000000-0000-0000-0000-0000000380f0'), 'paying after the lock starts a month today');
update public.tenants set paid_until = now() - interval '2 days' where id = '00000000-0000-0000-0000-0000000380f0';
select public.settle_subscription_payment('00000000-0000-0000-0000-0000000380e9', 'chrg_test_late2', 'successful', 1490);
select ok((select paid_until = now() - interval '2 days' + interval '1 month' from public.tenants where id = '00000000-0000-0000-0000-0000000380f0'), 'paying in the grace days continues from the last month');

-- Renewing by card.
select public.save_subscription_card('00000000-0000-0000-0000-0000000380f0', 'cust_test_abc12', 'Visa', '4242');
select is(jsonb_array_length(public.due_subscription_renewals(50)), 0, 'nothing is due mid-month');
update public.tenants set paid_until = now() + interval '2 hours' where id = '00000000-0000-0000-0000-0000000380f0';
insert into v (k, j) select 'due', public.due_subscription_renewals(50);
select is((select j -> 0 ->> 'customerId' from v where k = 'due'), 'cust_test_abc12', 'due the day before the month ends');
select is(jsonb_array_length(public.due_subscription_renewals(50)), 0, 'an undecided charge is not repeated');
select public.settle_subscription_payment((select (j -> 0 ->> 'id')::uuid from v where k = 'due'), null, 'failed', null, 'insufficient_fund');
select is(jsonb_array_length(public.due_subscription_renewals(50)), 0, 'after a refusal, not again the same day');
update public.subscription_payments set created_at = now() - interval '21 hours' where automatic;
select is(jsonb_array_length(public.due_subscription_renewals(50)), 1, 'but the next day');
select pg_temp.login('00000000-0000-0000-0000-0000000380a0');
select lives_ok($$ select public.set_auto_renew('00000000-0000-0000-0000-0000000380f0', false) $$, 'the owner can stop automatic renewal');
select pg_temp.logout();
update public.subscription_payments set status = 'failed', created_at = now() - interval '21 hours' where automatic;
select is(jsonb_array_length(public.due_subscription_renewals(50)), 0, 'then nothing is charged');

select * from finish();
rollback;
