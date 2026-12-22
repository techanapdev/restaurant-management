-- pgTAP: set_branch_billing — who may change a branch's bill policy, validation,
-- and bills prepared afterwards use the new rates (parity with computeBill).
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Users: 1 owner, 2 cashier, 3 manager (branch), 4 owner of another shop
insert into auth.users (id, email) values
  ('0b000000-0000-0000-0000-000000000001', 'owner@bb.test'),
  ('0b000000-0000-0000-0000-000000000002', 'cashier@bb.test'),
  ('0b000000-0000-0000-0000-000000000003', 'manager@bb.test'),
  ('0b000000-0000-0000-0000-000000000004', 'other@bb.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('1b000000-0000-0000-0000-000000000001', 'BB', 'bb-1', 'growth', '0b000000-0000-0000-0000-000000000001'),
  ('1b000000-0000-0000-0000-000000000002', 'BB2', 'bb-2', 'growth', '0b000000-0000-0000-0000-000000000004');
-- Starts with inclusive VAT 7 %, no service charge, and a PromptPay account.
insert into public.branches (id, tenant_id, name, code, settings) values
  ('2b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', 'B1', 'B1',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0},"payment":{"promptPayId":"0812345678"},"qr":{"enabled":true}}'),
  ('2b000000-0000-0000-0000-000000000002', '1b000000-0000-0000-0000-000000000002', 'X1', 'X1', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('1b000000-0000-0000-0000-000000000001', '0b000000-0000-0000-0000-000000000002', 'cashier',        '2b000000-0000-0000-0000-000000000001'),
  ('1b000000-0000-0000-0000-000000000001', '0b000000-0000-0000-0000-000000000003', 'branch_manager', '2b000000-0000-0000-0000-000000000001');

-- A party with 1× Steak 100 baht.
insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult) values
  ('5b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001', 'T1', 1);
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values
  ('6b000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001',
   '5b000000-0000-0000-0000-000000000001', 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status) values
  ('6c000000-0000-0000-0000-000000000001', '1b000000-0000-0000-0000-000000000001', '2b000000-0000-0000-0000-000000000001',
   '6b000000-0000-0000-0000-000000000001', 'Steak', 1, 100, 'served');

create function pg_temp.good() returns jsonb language sql as $$
  select '{"billing":{"vatMode":"exclusive","vatRate":0.07,"serviceChargeRate":0.1},
           "payTiming":{"dine_in":"before","takeaway":"after"},
           "paymentMethods":["transfer","cash","cash"]}'::jsonb $$;
create function pg_temp.with(p_path text[], p_value jsonb) returns jsonb language sql as $$
  select jsonb_set(pg_temp.good(), p_path, p_value) $$;

-- ---------------------------------------------------------------------------
-- Who may change it
-- ---------------------------------------------------------------------------
select pg_temp.login('0b000000-0000-0000-0000-000000000002');  -- cashier
select throws_ok($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001', pg_temp.good()) $$,
  'PT403', null, 'cashiers cannot change the bill policy');
reset role;

select pg_temp.login('0b000000-0000-0000-0000-000000000004');  -- another shop's owner
select throws_ok($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001', pg_temp.good()) $$,
  'PT404', null, 'another shop cannot see or change the branch');
reset role;

select pg_temp.login('0b000000-0000-0000-0000-000000000003');  -- branch manager
select throws_ok($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000002', pg_temp.good()) $$,
  'PT404', null, 'a manager cannot change a branch of another shop');

-- ---------------------------------------------------------------------------
-- Validation
-- ---------------------------------------------------------------------------
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,serviceChargeRate}', '0.25')) $$, '%0-20%%', 'service charge above 20 % is refused');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,serviceChargeRate}', '-0.01')) $$, '%0-20%%', 'negative service charge is refused');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,vatRate}', '0.5')) $$, '%VAT%', 'VAT above 10 % is refused');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,vatRate}', '"0.07"')) $$, '%ตัวเลข%', 'rates must be numbers');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,vatMode}', '"added"')) $$, '%VAT%', 'unknown VAT mode is refused');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{payTiming,dine_in}', '"later"')) $$, '%ก่อน%', 'pay timing must be before or after');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{paymentMethods}', '[]')) $$, '%อย่างน้อย 1%', 'at least one payment method');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{paymentMethods}', '["cash","bitcoin"]')) $$, '%วิธีรับชำระไม่ถูกต้อง%', 'unknown payment method is refused');
select throws_like($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{paymentMethods}', '["other"]')) $$, '%วิธีรับชำระไม่ถูกต้อง%', '"other" is not a method the till takes');

-- ---------------------------------------------------------------------------
-- Saving
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001', pg_temp.good()) $$,
  'a branch manager can change the bill policy');
reset role;
select is((select settings -> 'billing' from public.branches where id = '2b000000-0000-0000-0000-000000000001'),
  '{"vatMode":"exclusive","vatRate":0.07,"serviceChargeRate":0.1}'::jsonb, 'billing stored in the shape bill_policy reads');
select is((select settings -> 'payTiming' from public.branches where id = '2b000000-0000-0000-0000-000000000001'),
  '{"dine_in":"before","takeaway":"after"}'::jsonb, 'pay timing stored per channel');
select is((select settings -> 'paymentMethods' from public.branches where id = '2b000000-0000-0000-0000-000000000001'),
  '["cash","transfer"]'::jsonb, 'payment methods stored once each, in a fixed order');
select is((select (settings -> 'payment', settings -> 'qr')::text from public.branches where id = '2b000000-0000-0000-0000-000000000001'),
  '("{""promptPayId"": ""0812345678""}","{""enabled"": true}")', 'PromptPay account and other settings untouched');
select is((select (vat_mode, vat_rate, service_rate)::text from app.bill_policy('2b000000-0000-0000-0000-000000000001')),
  '(exclusive,0.07,0.1)', 'bill_policy reads the new rates');

-- A bill prepared after the change uses them: 100 baht, 10 % service, 7 % VAT on top
-- = 10.00 + 7.70 → 117.70 (computeBill: serviceCharge 1000, vat 770, total 11770).
create temp table bill_id (v uuid);
grant all on bill_id to authenticated;
select pg_temp.login('0b000000-0000-0000-0000-000000000002');  -- cashier
insert into bill_id select public.prepare_session_bill('5b000000-0000-0000-0000-000000000001');
select is((select (subtotal, service_charge, vat, total)::text from public.bills where id = (select v from bill_id)),
  '(100.00,10.00,7.70,117.70)', 'new bills use the new rates (parity with computeBill)');
reset role;

select pg_temp.login('0b000000-0000-0000-0000-000000000001');  -- owner (brand-wide)
select lives_ok($$ select public.set_branch_billing('2b000000-0000-0000-0000-000000000001',
  pg_temp.with('{billing,vatMode}', '"none"')) $$, 'the owner can change it too');
reset role;

select * from finish();
rollback;
