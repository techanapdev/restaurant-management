-- pgTAP: admins configure plans; a shop keeps its terms until it pays again, unless an admin changes that shop.
begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.pay(p_tenant uuid, p_cycle text default 'monthly') returns numeric language plpgsql as $$
declare pay jsonb; v_charge text;
begin
  pay := public.start_subscription_payment(p_tenant, (select plan_key from public.tenants where id = p_tenant), 'promptpay', p_cycle);
  reset role;
  v_charge := 'chrg_test_' || substr(md5(pay ->> 'id'), 1, 16);
  update public.subscription_payments set charge_id = v_charge where id = (pay ->> 'id')::uuid;
  perform public.settle_subscription_payment((pay ->> 'id')::uuid, v_charge, 'successful', (pay ->> 'amount')::numeric);
  return (pay ->> 'amount')::numeric;
end $$;
\set admin '\'00000000-0000-0000-0000-0000000530a0\''
\set owner '\'00000000-0000-0000-0000-0000000530a1\''
\set shop '\'00000000-0000-0000-0000-0000000530f0\''
\set other '\'00000000-0000-0000-0000-0000000530f1\''

insert into auth.users (id, email, email_confirmed_at) values (:admin, 'admin53@shop.test', now()), (:owner, 'owner53@shop.test', now());
insert into public.platform_staff (user_id, role) values (:admin, 'admin');

-- Who may.
select pg_temp.login(:owner);
select throws_ok($$select public.admin_plans()$$, '42501', null, 'an owner cannot list the configuration');
select throws_ok($$select public.save_plan(null, 'X', 1, 1, null, '{}', true)$$, '42501', null, 'nor save a plan');
select throws_ok($$select public.set_shop_terms('00000000-0000-0000-0000-0000000530f0', 'starter', 'monthly', 99, 1, null, '{}', null)$$, '42501', null, 'nor give a shop a deal');
select throws_ok($$update public.plans set monthly_price = 1$$, '42501', null, 'nor write the table');
select throws_ok($$select * from public.tenant_terms$$, '42501', null, 'nor read the terms table (it holds our notes)');

-- Create.
select pg_temp.login(:admin);
select throws_ok($$select public.save_plan(null, 'A53', 2, null, null, '{}', true)$$, 'P0001', null, 'a plan on sale needs a price');
select throws_ok($$select public.save_plan(null, 'A53', 0, 100, null, '{}', true)$$, 'P0001', null, 'at least one branch');
select throws_ok($$select public.save_plan(null, 'A53', 2, 100, null, '{"pos": false}', true)$$, 'P0001', null, 'an unknown feature is refused');
create temp table k as select public.save_plan(null, ' A53 ', 2, 100, 1000, '{"line": false}', true) ->> 'key' as key;
select is((select name || branch_quota || published from public.plans where key = (select key from k)), 'A532true', 'a plan is created');
select throws_ok($$select public.save_plan(null, 'a53', 2, 100, null, '{}', true)$$, 'P0001', 'มีแพ็กเกจชื่อนี้แล้ว', 'names are unique');
select is((select p -> 'features' from jsonb_array_elements(public.admin_plans()) p where p ->> 'name' = 'A53'),
  '{"line": false, "history": true, "promotions": true, "online_booking": true, "stock": true, "delivery_apps": true, "accounting": true}'::jsonb, 'a feature is on unless switched off');

-- A shop subscribes.
reset role;
insert into public.tenants (id, name, slug, plan_key, status, trial_ends_at) select :shop, 'ร้าน 53', 'shop-53', key, 'trial', now() + interval '3 days' from k;
insert into public.tenants (id, name, slug, plan_key, status) select :other, 'ร้าน 53 ข', 'other-53', key, 'active' from k;
insert into public.role_assignments (tenant_id, user_id, role_key) values (:shop, :owner, 'owner'), (:other, :owner, 'owner');
insert into public.branches (tenant_id, name, code) values (:shop, 'หนึ่ง', 'A1'), (:shop, 'สอง', 'A2');
select throws_ok($$insert into public.branches (tenant_id, name, code) values ('00000000-0000-0000-0000-0000000530f0', 'สาม', 'A3')$$, 'P0001', null, 'the plan limits branches');
select pg_temp.login(:owner);
select throws_ok($$select public.start_subscription_payment('00000000-0000-0000-0000-0000000530f0', (select plan_key from public.tenants where id = '00000000-0000-0000-0000-0000000530f0'), 'promptpay', 'monthly', 99)$$,
  'PT409', null, 'a payment at a price that has changed is refused');
select is(pg_temp.pay(:shop), 100::numeric, 'the first month at the list price');
select is((select status::text from public.tenants where id = :shop), 'active', 'the shop is active');
create temp table paid as select paid_until from public.tenants where id = :shop;

-- The plan gets worse: more expensive, fewer branches, one feature less.
select pg_temp.login(:admin);
select is((select public.save_plan(key, 'A53', 1, 150, 1500, '{"line": false, "history": false}', true) ->> 'told' from k), '2', 'owners are told');
reset role;
select is((select count(*)::int from public.notifications where tenant_id = :shop and kind = 'plan_changed'), 1, 'in their notifications');
select is((select quota from app.branch_quota_of(:shop)), 2, 'the shop keeps its limit');
select ok(app.has_feature(:shop, 'history'), 'and its features');
select pg_temp.login(:owner);
select is((select (t #>> '{now,monthly}')::numeric || '/' || (t #>> '{now,branches}') || '/' || (t #>> '{next,branches}') from public.shop_terms(:shop) t), '100.00/2/1', 'the owner sees both terms');
select is((select (t #>> '{next,monthly}')::numeric from public.shop_terms(:shop) t), 100::numeric, 'a raise waits a week');
reset role;
update public.plans set price_raised_at = now() - interval '8 days' where key = (select key from k);
select pg_temp.login(:owner);
select is((select (t #>> '{next,monthly}')::numeric from public.shop_terms(:shop) t), 150::numeric, 'then it is the next price');
select is(pg_temp.pay(:shop), 150::numeric, 'paid at renewal, though the shop has more branches than the plan now allows');
select is((select quota from app.branch_quota_of(:shop)), 1, 'and the new terms start');
select ok(not app.has_feature(:shop, 'history'), 'features too');
select is((select count(*)::int from public.branches where tenant_id = :shop and active), 2, 'no branch is closed');
select is((select t.paid_until from public.tenants t where t.id = :shop), (select paid_until + interval '1 month' from paid), 'one more month');

-- A deal for one shop.
select pg_temp.login(:admin);
select throws_ok(format($$select public.set_shop_terms('00000000-0000-0000-0000-0000000530f0', %L, 'monthly', 1, null, null, '{}', null)$$, (select key from k)), 'P0001', null, 'a limit below the open branches is refused');
select lives_ok(format($$select public.set_shop_terms('00000000-0000-0000-0000-0000000530f0', %L, 'yearly', 5, 80, 800, '{"history": true}', 'ดีล 53')$$, (select key from k)), 'an admin gives a deal');
select is((select t #>> '{deal,note}' || (t ->> 'special') from public.admin_shop_terms(:shop) t), 'ดีล 53true', 'and sees it');
reset role;
select is((select quota from app.branch_quota_of(:shop)), 5, 'more branches at once');
select ok(app.has_feature(:shop, 'history'), 'the feature too');
select is((select quota from app.branch_quota_of(:other)), 2, 'other shops are untouched');
select pg_temp.login(:owner);
select ok(not (public.shop_terms(:shop) ? 'deal'), 'the owner does not see our note');
create temp table before_year as select paid_until from public.tenants where id = :shop;
select is(pg_temp.pay(:shop, 'yearly'), 800::numeric, 'the deal price, yearly');
select is((select t.paid_until from public.tenants t where t.id = :shop), (select paid_until + interval '1 year' from before_year), 'for a year');
select is((select cycle || deal_yearly from public.tenant_terms where tenant_id = :shop), 'yearly800.00', 'the deal stays for the next round');
select is((select count(*)::int from public.plan_log where tenant_id = :shop and by_user = :admin and after ->> 'deal_note' = 'ดีล 53'), 1, 'who and what is logged');

-- Bring a shop to the current terms, or to another plan, on purpose.
select pg_temp.login(:admin);
select lives_ok(format($$select public.set_shop_terms('00000000-0000-0000-0000-0000000530f1', %L, 'monthly', null, null, null, '{}', null, true)$$, (select key from k)), 'update one shop now');
reset role;
select is((select quota from app.branch_quota_of(:other)), 1, 'it has the current terms');
select pg_temp.login(:admin);
select lives_ok($$select public.set_shop_terms('00000000-0000-0000-0000-0000000530f0', 'growth', 'monthly', null, null, null, '{}', null)$$, 'move a shop to another plan');
reset role;
select is((select plan_key || branch_quota || coalesce(deal_yearly::text, '-') from public.tenant_terms where tenant_id = :shop), 'growth3-', 'on its terms, without the old deal');

-- Features gate new use.
select throws_ok($$insert into public.line_settings (tenant_id, liff_id) values ('00000000-0000-0000-0000-0000000530f1', '1234567-AbCdEfGh')$$, 'P0001', null, 'LINE cannot be connected without it');
update public.tenant_terms set features = '{"promotions": false}' where tenant_id = :other;
select throws_ok($$insert into public.promotions (tenant_id, name, kind, value) values ('00000000-0000-0000-0000-0000000530f1', 'ลด', 'percent', 10)$$, 'P0001', null, 'nor a promotion started');
select lives_ok($$insert into public.promotions (tenant_id, name, kind, value, active) values ('00000000-0000-0000-0000-0000000530f1', 'ลด', 'percent', 10, false)$$, 'one that is off is fine');

-- Hidden plans.
select pg_temp.login(:admin);
select lives_ok($$select public.save_plan(key, 'A53', 1, 150, 1500, '{}', false) from k$$, 'hide it');
select pg_temp.login(:owner);
select is((select count(*)::int from public.plans where key = (select key from k)), 1, 'a shop on a hidden plan still sees it');
select is(pg_temp.pay(:other), 150::numeric, 'and can pay for it');
reset role;
delete from public.role_assignments where tenant_id = :other;
select pg_temp.login(:owner);
select is((select count(*)::int from public.plans where key = (select key from k)), 0, 'others do not');
select throws_ok(format($$select public.start_trial('ร้าน', 'cafe', %L)$$, (select key from k)), 'P0001', 'ไม่พบแพ็กเกจนี้', 'nor start a trial on it');
reset role;
select lives_ok(format($$select public.submit_sales_lead('ร้านลีด', 'คน', '0899990053', 1, 'v', null, %L)$$, (select key from k)), 'a request naming it is kept');
select is((select plan_key from public.sales_leads where phone = '0899990053'), null, 'without the plan');
select * from finish();
rollback;
