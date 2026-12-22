-- pgTAP: checkout — bill a party, split / move / merge, discounts, payments, auto-close.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Users: 1 owner, 2 waiter, 3 cashier, 4 manager
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@c.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@c.test'),
  ('00000000-0000-0000-0000-000000000003', 'cashier@c.test'),
  ('00000000-0000-0000-0000-000000000004', 'manager@c.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'C', 'cc-1', 'growth', '00000000-0000-0000-0000-000000000001');
-- Inclusive VAT 7 %, service charge 10 %.
insert into public.branches (id, tenant_id, name, code, settings) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0.1}}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter',         '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'cashier',        '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'branch_manager', '20000000-0000-0000-0000-000000000001');
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T1', '90000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T2', '90000000-0000-0000-0000-000000000002');
insert into public.buffet_packages (id, tenant_id, name, price_adult, price_child, duration_minutes, rules)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Buffet', 300, 150, 60,
        '{"overtime_fee_per_15min":40,"grace_minutes":0}');

-- Party at T1: 2× Steak 100 + 1× Soda 50 (one Soda voided) = 250.
insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T1', 2);
insert into public.table_session_tables (tenant_id, session_id, table_id) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000001', 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status) values
  ('61000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Steak', 2, 100, 'served'),
  ('61000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Soda', 1, 50, 'served'),
  ('61000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Soda', 1, 50, 'voided');

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
create function pg_temp.bill(k text) returns text language sql as $$
  select (subtotal, discount, service_charge, vat, total, status)::text from public.bills where id = pg_temp.id(k) $$;

-- ---------------------------------------------------------------------------
-- Money rules (parity with packages/restaurant computeBill tests)
-- ---------------------------------------------------------------------------
select is((select (subtotal, discount, service_charge, vat, total)::text from app.compute_totals(250, 0, 'inclusive', 0.07, 0.1)),
  '(250,0,25.00,17.99,275.00)', 'inclusive VAT with service charge');
select is((select (service_charge, vat, total)::text from app.compute_totals(100, 0, 'exclusive', 0.07, 0.1)),
  '(10.00,7.70,117.70)', 'exclusive VAT is added on top');
select is((select (service_charge, vat, total)::text from app.compute_totals(100, 20, 'none', 0.07, 0)),
  '(0.00,0,80.00)', 'no VAT, discount before service charge');

-- ---------------------------------------------------------------------------
-- Prepare
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000002');  -- waiter
select throws_ok($$ select public.prepare_session_bill('50000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'waiters cannot check out');
select throws_ok(
  $$ insert into public.bills (id, tenant_id, branch_id, total) values
       (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1) $$,
  '42501', null, 'bills cannot be written directly');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000003');  -- cashier
insert into ids select 'b1', public.prepare_session_bill('50000000-0000-0000-0000-000000000001');
select is(pg_temp.bill('b1'), '(250.00,0.00,25.00,17.99,275.00,open)', 'bill: items, service charge, VAT; voided item left out');
select is((select status::text from public.table_sessions where id = '50000000-0000-0000-0000-000000000001'),
  'billing', 'party moves to billing (QR ordering stops)');
select is(public.prepare_session_bill('50000000-0000-0000-0000-000000000001'), pg_temp.id('b1'), 'preparing again reuses the bill');
select is((select count(*)::int from public.bill_lines where bill_id = pg_temp.id('b1')), 2, '... without duplicating lines');
select throws_ok(
  $$ insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount) values
       (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', pg_temp.id('b1'), 'cash', 1) $$,
  '42501', null, 'payments cannot be written directly');

-- ---------------------------------------------------------------------------
-- Split evenly, merge back, move lines
-- ---------------------------------------------------------------------------
select is(array_length(public.split_bill_evenly(pg_temp.id('b1'), 3), 1), 3, 'split into 3 bills');
select is((select sum(subtotal) from public.bills where session_id = '50000000-0000-0000-0000-000000000001'), 250.00::numeric,
  'split subtotals add up exactly');
select is((select string_agg(subtotal::text, ',' order by subtotal) from public.bills where session_id = '50000000-0000-0000-0000-000000000001'),
  '83.33,83.33,83.34', 'leftover satang go to one bill');
select lives_ok($$
  select public.merge_bills(pg_temp.id('b1'), b.id) from public.bills b
   where b.session_id = '50000000-0000-0000-0000-000000000001' and b.id <> pg_temp.id('b1') $$, 'merge the split bills back');
select is(pg_temp.bill('b1'), '(250.00,0.00,25.00,17.99,275.00,open)', 'merged bill is whole again');
select is((select string_agg(qty::text || 'x' || description, ',' order by description) from public.bill_lines where bill_id = pg_temp.id('b1')),
  '1.000xSoda,2.000xSteak', 'split pieces merge back into whole lines');

insert into ids select 'b2', public.move_bill_lines(pg_temp.id('b1'),
  jsonb_build_array(jsonb_build_object('line_id', (select id from public.bill_lines where bill_id = pg_temp.id('b1') and description = 'Steak'), 'qty', 1)));
select is((select (b1.subtotal, b2.subtotal)::text from public.bills b1, public.bills b2 where b1.id = pg_temp.id('b1') and b2.id = pg_temp.id('b2')),
  '(150.00,100.00)', 'one Steak moved to its own bill');
select throws_like($$ select public.move_bill_lines(pg_temp.id('b2'),
  jsonb_build_array(jsonb_build_object('line_id', (select id from public.bill_lines where bill_id = pg_temp.id('b2')), 'qty', 1))) $$,
  '%อย่างน้อยหนึ่งรายการ%', 'cannot move every line off a bill');

-- ---------------------------------------------------------------------------
-- Discounts
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.set_bill_discount(pg_temp.id('b1'), 50, 'friend') $$, '42501', null, 'cashiers cannot discount');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000004');  -- manager
select throws_like($$ select public.set_bill_discount(pg_temp.id('b1'), 50, '') $$, '%เหตุผล%', 'a discount needs a reason');
select public.set_bill_discount(pg_temp.id('b1'), 50, 'regular');
select is(pg_temp.bill('b1'), '(150.00,50.00,10.00,7.20,110.00,open)', 'discount comes before service charge and VAT');
reset role;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000003');  -- cashier
select throws_like($$ select public.record_payment(gen_random_uuid(), pg_temp.id('b1'), 'cash', 120) $$,
  '%ไม่เกินยอดค้าง%', 'cannot pay more than is due');
select is(public.record_payment('70000000-0000-0000-0000-000000000001', pg_temp.id('b1'), 'cash', 110) ->> 'billStatus',
  'paid', 'cash confirmed at once; bill paid');
select is(public.record_payment('70000000-0000-0000-0000-000000000001', pg_temp.id('b1'), 'cash', 110) ->> 'status',
  'confirmed', 'resending a payment is a no-op');
select is(public.record_payment('70000000-0000-0000-0000-000000000002', pg_temp.id('b2'), 'promptpay', 110) ->> 'status',
  'pending', 'PromptPay waits for confirmation');
select is((select status::text from public.table_sessions where id = '50000000-0000-0000-0000-000000000001'),
  'billing', 'table stays open while a bill is unpaid');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000002');  -- waiter
select throws_ok($$ select public.confirm_payment('70000000-0000-0000-0000-000000000002', true) $$,
  '42501', null, 'waiters cannot confirm payments');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select public.confirm_payment('70000000-0000-0000-0000-000000000002', true);
select is((select status::text from public.table_sessions where id = '50000000-0000-0000-0000-000000000001'),
  'closed', 'last payment confirmed: the table closes itself');
select is((select count(*)::int from public.payments where bill_id in (pg_temp.id('b1'), pg_temp.id('b2'))), 2,
  'exactly two payments recorded');
reset role;

-- ---------------------------------------------------------------------------
-- Buffet party: per-head charges and overtime
-- ---------------------------------------------------------------------------
insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, guests_child, buffet_package_id, opened_at, due_at) values
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'T2', 2, 1, '40000000-0000-0000-0000-000000000001', now() - interval '80 minutes', now() - interval '20 minutes');
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000002', 'qr', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, buffet_included) values
  ('61000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000002', 'Included', 3, 0, true);

select pg_temp.login('00000000-0000-0000-0000-000000000003');
insert into ids select 'b3', public.prepare_session_bill('50000000-0000-0000-0000-000000000002');
select is((select string_agg(kind || ':' || qty::text || 'x' || unit_price::text, ' ' order by kind, unit_price desc)
             from public.bill_lines where bill_id = pg_temp.id('b3')),
  'buffet:2.000x300.00 buffet:1.000x150.00 overtime:3.000x80.00', 'per-head prices; 20 min over = 2 blocks of 40; included items not billed');
select lives_ok($$ select public.reopen_session('50000000-0000-0000-0000-000000000002') $$, 'back to ordering');
select is((select count(*)::int from public.bills where session_id = '50000000-0000-0000-0000-000000000002'), 0,
  'unpaid bill dropped on reopen');
reset role;

select * from finish();
rollback;
