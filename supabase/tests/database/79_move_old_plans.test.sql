-- pgTAP: shops on the old plans move: what is included at once, the price at the next payment,
-- told to the owner, and no card charged for it within a week.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
\set owner '''00000000-0000-0000-0000-0000000790a0'''
\set shop '''00000000-0000-0000-0000-0000000790f0'''
\set deal '''00000000-0000-0000-0000-0000000790f1'''
insert into auth.users (id, email, email_confirmed_at) values (:owner, 'owner79@shop.test', now());
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status, paid_until) values
  (:shop, 'ร้าน 79', 'shop-seventynine', 'growth', :owner, 'active', now() + interval '2 hours'),
  (:deal, 'ร้านดีล 79', 'deal-seventynine', 'growth', :owner, 'active', now() + interval '20 days');
insert into public.branches (tenant_id, name, code) values (:shop, 'หนึ่ง', 'A'), (:shop, 'สอง', 'B'), (:deal, 'หนึ่ง', 'A');
update public.tenant_terms set cycle = 'yearly' where tenant_id = :shop;
update public.tenant_terms set deal_monthly = 1000 where tenant_id = :deal;
insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, method, charge_id, status, settled_at, period_start, period_end) values (:shop, 'growth', 'yearly', 14900, 'card', 'chrg_test_79a', 'successful', now() - interval '1 year', now() - interval '1 year', now() + interval '2 hours');
select public.save_subscription_card(:shop, 'cust_test_79abc', 'Visa', '4242');

select ok(app.move_shops('growth', 'pro') >= 1, 'shops move');
select is((select plan_key from public.tenants where id = :shop), 'pro', 'to the new plan');
select is((select cycle from public.tenant_terms where tenant_id = :shop), 'yearly', 'still paying by the year');
select ok(app.has_feature(:shop, 'stock'), 'with the add-ons at once');
select ok((select paid_until > now() and status = 'active' from public.tenants where id = :shop), 'and the time it paid for');
select is(app.plan_price(:shop, 'pro', 'yearly'), 19800::numeric, 'the next payment is for its two branches');
select is((select body from public.notifications where tenant_id = :shop and kind = 'plan_changed'),
  'ใช้ส่วนเสริมได้ครบทันที รอบชำระถัดไป 19,800 บาทต่อปี คิดตามสาขาที่เปิดอยู่', 'the owner is told how much');
select is((select plan_key from public.tenants where id = :deal), 'growth', 'a shop with its own price stays');
select is(app.move_shops('growth', 'pro'), 0, 'nothing is moved twice');

select ok(not public.due_subscription_renewals(200) @> jsonb_build_array(jsonb_build_object('tenantId', :shop)), 'no card is charged in the first week');
update public.tenant_terms set agreed_at = now() - interval '8 days' where tenant_id = :shop;
select ok(public.due_subscription_renewals(200) @> jsonb_build_array(jsonb_build_object('tenantId', :shop, 'amount', 19800)), 'then it is, at the new price');
select ok(not has_function_privilege('authenticated', 'app.move_shops(text, text)', 'execute'), 'moving shops is ours');
select * from finish();
rollback;
