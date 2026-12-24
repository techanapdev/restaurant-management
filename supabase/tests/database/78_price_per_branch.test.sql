-- pgTAP: plans priced per branch. A shop pays the price times its open branches (at least the
-- plan's minimum); old flat plans and agreed deals stay a total; a year covers the branches paid for.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;
\set owner '''00000000-0000-0000-0000-0000000780a0'''
\set admin '''00000000-0000-0000-0000-0000000780a1'''
\set shop '''00000000-0000-0000-0000-0000000780f0'''
\set old '''00000000-0000-0000-0000-0000000780f1'''

-- The price list.
select results_eq($$ select name, per_branch, min_branches, monthly_price, yearly_price from public.plans where key in ('starter', 'pro', 'chain_branch') and published order by monthly_price $$,
  $$ values ('Starter', true, 1, 590::numeric, 5900::numeric), ('Chain', true, 5, 790, 7900), ('Pro', true, 1, 990, 9900) $$, 'three plans on sale, per branch');
select is((select count(*)::int from public.plans where key in ('growth', 'chain') and published), 0, 'the old Growth and Chain are not sold');
select ok((select bool_and(not (features ? 'stock' or features ? 'accounting' or features ? 'delivery_apps')) from public.plans where key in ('pro', 'chain_branch')), 'Pro and Chain leave no add-on out');

insert into auth.users (id, email, email_confirmed_at) values (:owner, 'owner78@shop.test', now()), (:admin, 'admin78@shop.test', now());
insert into public.platform_staff (user_id, role) values (:admin, 'admin');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status, trial_ends_at) values
  (:shop, 'ร้าน 78', 'shop-seventyeight', 'pro', :owner, 'trial', now() + interval '3 days'),
  (:old, 'ร้านเดิม 78', 'old-seventyeight', 'growth', :owner, 'trial', now() + interval '3 days');
insert into public.branches (tenant_id, name, code) values (:shop, 'หนึ่ง', 'A'), (:shop, 'สอง', 'B'), (:old, 'หนึ่ง', 'A'), (:old, 'สอง', 'B');
insert into public.branches (tenant_id, name, code, active) values (:shop, 'ปิดแล้ว', 'C', false);

-- What is due.
select is(app.plan_price(:shop, 'pro', 'monthly'), 1980::numeric, 'two open branches, two prices; a closed one is free');
select is(app.plan_price(:shop, 'pro', 'yearly'), 19800::numeric, 'by the year too');
select is(app.plan_price(:shop, 'chain_branch', 'monthly'), 3950::numeric, 'Chain is paid for five branches at least');
select is(app.plan_price(:old, 'growth', 'monthly'), 1490::numeric, 'an old plan keeps one price for the shop');
select ok((select app.has_feature(:shop, 'stock') and app.has_feature(:shop, 'accounting') and app.has_feature(:shop, 'delivery_apps')), 'Pro has the add-ons');

select pg_temp.login(:owner);
select is((public.shop_terms(:shop) -> 'due' ->> 'monthly')::numeric, 1980::numeric, 'the owner sees what is due');
select is(public.shop_terms(:shop) -> 'next' ->> 'perBranch', 'true', 'and that the price is per branch');
select throws_ok(format($$ select public.start_subscription_payment(%L, 'pro', 'card', 'monthly', 990) $$, :shop), 'PT409', null, 'paying for one branch is refused');
create temp table pay as select (public.start_subscription_payment(:shop, 'pro', 'card', 'monthly', 1980) ->> 'id')::uuid id;
reset role;
select is((select amount || '/' || branches from public.subscription_payments where id = (select id from pay)), '1980.00/2', 'the payment says for how many');
select public.attach_subscription_charge((select id from pay), 'chrg_test_78a');
select is(public.settle_subscription_payment((select id from pay), 'chrg_test_78a', 'successful', 1980), 'successful', 'paid');

-- By the month a new branch is on the next bill.
select lives_ok(format($$ insert into public.branches (tenant_id, name, code) values (%L, 'สาม', 'D') $$, :shop), 'a branch opens mid-month');
select is(app.plan_price(:shop, 'pro', 'monthly'), 2970::numeric, 'and is on the next bill');

-- By the year the shop has the branches it paid for.
select pg_temp.login(:owner);
create temp table pay2 as select (public.start_subscription_payment(:shop, 'pro', 'card', 'yearly', 29700) ->> 'id')::uuid id;
reset role;
select public.attach_subscription_charge((select id from pay2), 'chrg_test_78b');
select public.settle_subscription_payment((select id from pay2), 'chrg_test_78b', 'successful', 29700);
select is((select quota from app.branch_quota_of(:shop)), 3, 'a year covers the three branches paid for');
select throws_ok(format($$ insert into public.branches (tenant_id, name, code) values (%L, 'สี่', 'E') $$, :shop), null, null, 'a fourth needs the team');

-- A deal is a total.
select pg_temp.login(:admin);
select lives_ok(format($$ select public.set_shop_terms(%L, 'pro', 'monthly', 10, 2500, null, '{}', null) $$, :shop), 'agree on a price');
reset role;
select is(app.plan_price(:shop, 'pro', 'monthly'), 2500::numeric, 'which is not multiplied');
select is(app.terms_view(:shop) -> 'next' ->> 'perBranch', 'false', 'nor shown per branch');

-- A raise waits a week for a shop that agreed to less, per branch.
update public.tenant_terms set deal_monthly = null where tenant_id = :shop;
select pg_temp.login(:admin);
select lives_ok($$ select public.save_plan('pro', 'Pro', 20, 1090, 9900, '{}', true, true, 1) $$, 'raise the price');
reset role;
select is(app.plan_price(:shop, 'pro', 'monthly'), 2970::numeric, 'this week at the agreed price');
update public.plans set price_raised_at = now() - interval '8 days' where key = 'pro';
select is(app.plan_price(:shop, 'pro', 'monthly'), 3270::numeric, 'then at the new one');

-- The team's form.
select pg_temp.login(:admin);
select throws_ok($$ select public.save_plan('pro', 'Pro', 20, 1090, 9900, '{}', true, false, 1) $$, 'P0001', null, 'how a plan is priced cannot change under its shops');
select throws_ok($$ select public.save_plan(null, 'X78', 3, 100, null, '{}', true, true, 5) $$, 'P0001', null, 'a minimum above the maximum is refused');
reset role;
select ok(not has_function_privilege('anon', 'public.save_plan(text, text, integer, numeric, numeric, jsonb, boolean, boolean, integer)', 'execute'), 'plans are for signed-in admins');
select ok(not has_function_privilege('authenticated', 'app.plan_price(uuid, text, text)', 'execute'), 'prices are asked through the shop''s own functions');
select * from finish();
rollback;
