-- pgTAP: daily close and cash drawer — open/count/close, totals from confirmed
-- payments of the business day, double close refused, who may do it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Users: 1 owner, 2 manager B1, 3 cashier B1, 4 manager B2, 5 owner of another shop
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@dc.test'),
  ('00000000-0000-0000-0000-000000000002', 'manager@dc.test'),
  ('00000000-0000-0000-0000-000000000003', 'cashier@dc.test'),
  ('00000000-0000-0000-0000-000000000004', 'manager2@dc.test'),
  ('00000000-0000-0000-0000-000000000005', 'other@dc.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('10000000-0000-0000-0000-000000000001', 'DC', 'dc-1', 'growth', '00000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', 'Other', 'dc-2', 'growth', '00000000-0000-0000-0000-000000000005');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'B2', 'B2'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'C1', 'C1');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'branch_manager', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'cashier',        '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'branch_manager', '20000000-0000-0000-0000-000000000002');

-- Sales data (written as the database owner; the app writes these through checkout).
-- B1 today: paid bill 150 (discount 20) paid with cash 100 + PromptPay 50; a pending
-- cash payment 30 on another bill; a cash payment yesterday; B2 has its own cash sale.
insert into public.bills (id, tenant_id, branch_id, status, subtotal, discount, total, closed_at) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 170, 20, 150, now()),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'open', 30, 0, 30, null),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 70, 0, 70,
   app.day_start('Asia/Bangkok') - interval '1 minute'),
  ('40000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'paid', 999, 0, 999, now());
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, confirmed_at) values
  ('41000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'cash', 100, 'confirmed', now()),
  ('41000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'promptpay', 50, 'confirmed', now()),
  ('41000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'cash', 30, 'pending', null),
  ('41000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 'cash', 70, 'confirmed',
   app.day_start('Asia/Bangkok') - interval '1 minute'),
  ('41000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000004', 'cash', 999, 'confirmed', now());
-- One voided item today: 2 × 15.
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status, status_at) values
  ('61000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   '60000000-0000-0000-0000-000000000001', 'Soda', 2, 15, 'voided', now());

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;

-- ---------------------------------------------------------------------------
-- Who may open the drawer
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000003');  -- cashier (no dayclose.perform)
select throws_ok($$ select public.open_cash_drawer('20000000-0000-0000-0000-000000000001', 500) $$,
  'PT403', null, 'cashier without dayclose.perform cannot open the drawer');
select throws_ok($$ select public.day_close_status('20000000-0000-0000-0000-000000000001') $$,
  'PT404', null, 'cashier cannot read the close status');
select throws_ok(
  $$ insert into public.cash_drawer_sessions (tenant_id, branch_id, opening_float, opened_by) values
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1, auth.uid()) $$,
  '42501', null, 'drawers cannot be written directly');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000004');  -- manager of B2
select throws_ok($$ select public.open_cash_drawer('20000000-0000-0000-0000-000000000001', 500) $$,
  'PT403', null, 'a manager of another branch cannot open this drawer');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000005');  -- another shop
select throws_ok($$ select public.open_cash_drawer('20000000-0000-0000-0000-000000000001', 500) $$,
  'PT403', null, 'another shop cannot open this drawer');
select throws_ok($$ select public.close_day('20000000-0000-0000-0000-000000000001', null, 0) $$,
  'PT403', null, 'another shop cannot close this day');
reset role;

-- ---------------------------------------------------------------------------
-- Open, pay in / out, live expected cash
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000002');  -- manager B1
select throws_like($$ select public.record_cash_movement(gen_random_uuid(), '20000000-0000-0000-0000-000000000001', 'pay_in', 10, 'x') $$,
  '%ยังไม่ได้เปิดลิ้นชัก%', 'no pay-in before the drawer is open');
select throws_like($$ select public.open_cash_drawer('20000000-0000-0000-0000-000000000001', -1) $$,
  '%ไม่ถูกต้อง%', 'a negative float is refused');
insert into ids select 'drawer', public.open_cash_drawer('20000000-0000-0000-0000-000000000001', 500);
select isnt(pg_temp.id('drawer'), null, 'manager opens the drawer with a float');
select throws_like($$ select public.open_cash_drawer('20000000-0000-0000-0000-000000000001', 100) $$,
  '%เปิดลิ้นชักไว้แล้ว%', 'only one open drawer per branch');

select lives_ok($$ select public.record_cash_movement('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'pay_in', 200, 'แลกเหรียญ') $$,
  'pay-in recorded');
select lives_ok($$ select public.record_cash_movement('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'pay_in', 200, 'แลกเหรียญ') $$,
  'resending the same pay-in is a no-op');
select lives_ok($$ select public.record_cash_movement('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'pay_out', 50, 'ซื้อน้ำแข็ง') $$,
  'pay-out recorded');
select throws_like($$ select public.record_cash_movement(gen_random_uuid(), '20000000-0000-0000-0000-000000000001', 'pay_out', 10, '  ') $$,
  '%เหตุผล%', 'a pay-out needs a reason');
select is((select count(*)::int from public.cash_movements where drawer_id = pg_temp.id('drawer')), 2, 'two movements, no duplicate');

select is((select (s -> 'drawer' ->> 'openingFloat', s -> 'drawer' ->> 'cashSales', s -> 'drawer' ->> 'payIns', s -> 'drawer' ->> 'payOuts')::text
             from public.day_close_status('20000000-0000-0000-0000-000000000001') s),
  '(500.00,100.00,200.00,50.00)', 'status: float, confirmed cash sales today, pay-ins, pay-outs');
reset role;
select is((select expected from app.drawer_cash(pg_temp.id('drawer'))), 750.00::numeric,
  'expected cash = 500 + 100 + 200 − 50 (parity with expectedCash)');
select pg_temp.login('00000000-0000-0000-0000-000000000002');
select is((select s -> 'totals' -> 'byMethod' from public.day_close_status('20000000-0000-0000-0000-000000000001') s),
  '{"card": 0, "cash": 100.00, "other": 0, "transfer": 0, "promptpay": 50.00}'::jsonb,
  'running totals by method: confirmed payments of today only');

-- ---------------------------------------------------------------------------
-- Close the day
-- ---------------------------------------------------------------------------
select throws_like($$ select public.close_day('20000000-0000-0000-0000-000000000001') $$,
  '%นับเงิน%', 'the open drawer must be counted before closing');
select throws_like($$ select public.close_day('20000000-0000-0000-0000-000000000001', (now() at time zone 'Asia/Bangkok')::date + 1, 0) $$,
  '%ล่วงหน้า%', 'a future day cannot be closed');
insert into ids select 'close', public.close_day('20000000-0000-0000-0000-000000000001', null, 740, '{"500":1,"100":2,"20":2}', 'ขาด 10');
select is((select (business_date = (now() at time zone 'Asia/Bangkok')::date) from public.day_closes where id = pg_temp.id('close')),
  true, 'business date is today in Bangkok');
select is((select (payments_total, bills_count, discounts_total, voids_count, voids_total)::text from public.day_closes where id = pg_temp.id('close')),
  '(150.00,1,20.00,1,30.00)', 'totals: confirmed payments, paid bills, discounts and voids of the day');
select is((select totals_by_method ->> 'cash' from public.day_closes where id = pg_temp.id('close')),
  '100.00', 'cash total excludes pending, yesterday and other branches');
select is((select (cash_expected, cash_counted, cash_difference)::text from public.day_closes where id = pg_temp.id('close')),
  '(750.00,740.00,-10.00)', 'cash expected vs counted');
select is((select (closed_at is not null, day_close_id = pg_temp.id('close'), denominations ->> '500')::text
             from public.cash_drawer_sessions where id = pg_temp.id('drawer')),
  '(t,t,1)', 'the drawer is closed, counted by note, and belongs to the close');
select throws_like($$ select public.close_day('20000000-0000-0000-0000-000000000001', null, 0) $$,
  '%ปิดรอบวันนี้ไปแล้ว%', 'double close is refused');
select is(jsonb_array_length(public.day_close_history('20000000-0000-0000-0000-000000000001')), 1, 'history lists the close');
select is((public.day_close_history('20000000-0000-0000-0000-000000000001') -> 0 -> 'drawers' -> 0 -> 'movements' -> 1 ->> 'reason'),
  'ซื้อน้ำแข็ง', 'history carries drawers and their movements');
select throws_like($$ select public.print_z_report(pg_temp.id('close'), 'Z') $$,
  '%เครื่องพิมพ์%', 'Z-report print needs a receipt printer');
reset role;

-- ---------------------------------------------------------------------------
-- Who sees closes
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.day_closes), 0, 'cashier sees no closes');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.day_closes) + (select count(*)::int from public.cash_movements), 0,
  'a manager of another branch sees nothing of B1');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.day_closes), 1, 'the owner sees the close');
reset role;

select * from finish();
rollback;
