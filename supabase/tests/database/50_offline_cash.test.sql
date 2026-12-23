-- pgTAP: cash taken offline becomes one normal bill and payment, or waits for a manager; it is never lost,
-- never counted twice, and never changes a closed day.
begin;
create extension if not exists pgtap with schema extensions;
select plan(70);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.id(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000500' || p)::uuid $$;
grant execute on function pg_temp.login(uuid), pg_temp.id(text) to authenticated;

-- a0 owner, a1 manager, c0/c1 cashiers, c2 waiter, e0 owner of another shop
insert into auth.users (id, email) select pg_temp.id(x), x || '50@shop.test' from unnest(array['a0', 'a1', 'c0', 'c1', 'c2', 'e0']) x;
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  (pg_temp.id('f0'), 'ร้าน 50', 'shop-50', 'growth', pg_temp.id('a0')), (pg_temp.id('f1'), 'ร้านอื่น', 'shop-50b', 'growth', pg_temp.id('e0'));
insert into public.branches (id, tenant_id, name, code, settings) values
  (pg_temp.id('b0'), pg_temp.id('f0'), 'หลัก', 'ONE', '{"billing": {"vatMode": "exclusive", "vatRate": 0.07, "serviceChargeRate": 0.1}}'),
  (pg_temp.id('b1'), pg_temp.id('f1'), 'อื่น', 'ONE', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  (pg_temp.id('f0'), pg_temp.id('a1'), 'branch_manager', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c0'), 'cashier', pg_temp.id('b0')),
  (pg_temp.id('f0'), pg_temp.id('c1'), 'cashier', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c2'), 'waiter', pg_temp.id('b0'));
insert into public.cash_drawer_sessions (id, tenant_id, branch_id, opening_float, opened_by, opened_at) values
  (pg_temp.id('d0'), pg_temp.id('f0'), pg_temp.id('b0'), 500, pg_temp.id('a1'), now() - interval '3 hours');
insert into public.customers (id, tenant_id, phone, display_name) values (pg_temp.id('ca'), pg_temp.id('f0'), '0800000050', 'ลูกค้า 50');

-- Ten tables, each with one order of 2 × 50 (item 2n): with 10% service and 7% VAT on top, 117.70.
insert into public.table_sessions (id, tenant_id, branch_id, label, opened_at)
select pg_temp.id('0' || i), pg_temp.id('f0'), pg_temp.id('b0'), 'T' || i, now() - interval '2 hours' from generate_series(0, 9) i;
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at)
select pg_temp.id('1' || i), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('0' || i), 'dine_in', now() from generate_series(0, 9) i;
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status)
select pg_temp.id('2' || i), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('1' || i), 'ข้าว', 2, 50, 'served' from generate_series(0, 9) i;

-- What the device sends for table n: taken an hour ago by a clock that is a day wrong.
create function pg_temp.pay(n text, p_over jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id('5' || n), 'branchId', pg_temp.id('b0'), 'sessionId', pg_temp.id('0' || n), 'label', 'T' || n,
    'drawerId', pg_temp.id('d0'), 'amount', 117.70, 'tendered', 200, 'takenBy', pg_temp.id('c0'),
    'takenAt', now() - interval '25 hours', 'sentAt', now() - interval '24 hours', 'deviceId', 'pos-50',
    'lines', jsonb_build_array(jsonb_build_object('itemId', pg_temp.id('2' || n), 'name', 'ข้าว', 'qty', 2, 'unitPrice', 50))) || p_over
$$;
create function pg_temp.sync(n text, p_over jsonb default '{}') returns text language sql as $$
  select (r ->> 'status') || ':' || coalesce((select string_agg(x, ',') from jsonb_array_elements_text(r -> 'reasons') x), '')
    from public.sync_offline_payment(pg_temp.pay(n, p_over)) r
$$;
grant execute on function pg_temp.pay(text, jsonb), pg_temp.sync(text, jsonb) to authenticated;

-- Snapshot -------------------------------------------------------------------------------------------------
select pg_temp.login(pg_temp.id('c0'));
create temp table snap as select public.offline_cash_snapshot(pg_temp.id('b0')) as s;
grant all on snap to authenticated;
select is((select s -> 'drawer' ->> 'id' from snap)::uuid, pg_temp.id('d0'), 'a cashier''s snapshot names the open drawer');
select is((select jsonb_array_length(s -> 'tables') from snap), 10, 'and the open tables');
select is((select s -> 'policy' from snap), '{"vatMode": "exclusive", "vatRate": 0.07, "serviceChargeRate": 0.1}'::jsonb, 'and the bill policy');
select is((select t -> 'lines' -> 0 ->> 'amount' from snap, jsonb_array_elements(s -> 'tables') t where t ->> 'label' = 'T1'), '100.00', 'and what is on them');
select ok((select s::text from snap) !~ '(phone|email|opening|expected|customer)', 'no customers and no drawer money');
select pg_temp.login(pg_temp.id('c2'));
select throws_ok($$ select public.offline_cash_snapshot(pg_temp.id('b0')) $$, 'PT404', null, 'not for a waiter');
select pg_temp.login(pg_temp.id('e0'));
select throws_ok($$ select public.offline_cash_snapshot(pg_temp.id('b0')) $$, 'PT404', null, 'nor another shop');
select throws_ok($$ select pg_temp.sync('1') $$, '42501', null, 'which can''t send payments here either');
select pg_temp.login(pg_temp.id('c2'));
select throws_ok($$ select pg_temp.sync('1') $$, '42501', null, 'nor can a waiter');

-- The normal case ------------------------------------------------------------------------------------------
select pg_temp.login(pg_temp.id('c1'));
select is(pg_temp.sync('1'), 'settled:', 'a matching payment is settled');
select is(pg_temp.sync('1'), 'settled:', 'sending it again gives the same answer');
select is(public.sync_offline_payment(pg_temp.pay('1', '{"amount": 1}')) ->> 'amount', '117.70', 'even with other content');
reset role;
select is((select count(*)::int from public.payments where branch_id = pg_temp.id('b0')), 1, 'one payment');
select is((select b.status || ' ' || b.total from public.bills b where session_id = pg_temp.id('01')), 'paid 117.70', 'one paid bill, computed here');
select is((select status::text from public.table_sessions where id = pg_temp.id('01')), 'closed', 'the table is closed');
select is((select received_by from public.payments where id = pg_temp.id('51')), pg_temp.id('c0'), 'received by who took it');
select is((select confirmed_by from public.payments where id = pg_temp.id('51')), pg_temp.id('c1'), 'confirmed by who sent it');
select is((select confirmed_at from public.payments where id = pg_temp.id('51')), now(), 'counted when it arrived');
select is((select taken_at from public.offline_payments where id = pg_temp.id('51')), now() - interval '1 hour', 'taken an hour ago, whatever the device''s clock said');
select is((select cash_sales from app.drawer_cash(pg_temp.id('d0'))), 117.70, 'in the open drawer');
select ok(exists (select 1 from public.audit_log where table_name = 'offline_payments' and row_id = pg_temp.id('51')::text), 'audited');
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sync('2', jsonb_build_object('takenBy', pg_temp.id('e0'), 'takenAt', now() - interval '9 days', 'sentAt', now())), 'settled:', 'a stranger as taker, and a wild time');
select throws_ok($$ select pg_temp.sync('3', jsonb_build_object('amount', 0)) $$, '22023', null, 'no zero payments');
select throws_ok($$ select pg_temp.sync('3', jsonb_build_object('tendered', 100)) $$, '22023', null, 'nor less cash than the amount');
reset role;
select is((select taken_by from public.offline_payments where id = pg_temp.id('52')), pg_temp.id('c0'), 'the sender is recorded instead');
select is((select taken_at from public.offline_payments where id = pg_temp.id('52')), now() - interval '3 hours', 'not before the drawer opened');

-- What does not fit waits for a manager, and changes nothing yet --------------------------------------------
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sync('1', jsonb_build_object('id', pg_temp.id('61'))), 'needs_review:already_paid', 'a second device paid the same table');
select is(pg_temp.sync('3', '{"amount": 100}'), 'needs_review:total_differs', 'another total');
select is((select count(*)::int from public.bills where session_id = pg_temp.id('03')), 0, 'leaves no bill behind');
select is((select status::text from public.table_sessions where id = pg_temp.id('03')), 'open', 'and the table open');
select is(public.session_offline_cash(pg_temp.id('03')) ->> 'amount', '100.00', 'checkout can warn that cash was taken');
select ok((select (t ->> 'inReview')::boolean from jsonb_array_elements(public.offline_cash_snapshot(pg_temp.id('b0')) -> 'tables') t where t ->> 'label' = 'T3'), 'and so can the next snapshot');
select is((select count(*)::int from public.offline_payments), 0, 'cashiers can''t list them');
select throws_ok($$ select public.branch_offline_payments(pg_temp.id('b0')) $$, 'PT404', null, 'in any way');
select throws_ok($$ select public.resolve_offline_payment(pg_temp.id('53'), 'accept') $$, 'PT404', null, 'or settle them');
select throws_ok($$ insert into public.offline_payments (id) values (gen_random_uuid()) $$, '42501', null, 'or write them');
-- An order the server refused: on the device's bill, not here.
select is(pg_temp.sync('4', jsonb_build_object('amount', 176.55, 'lines', (pg_temp.pay('4') -> 'lines') ||
  jsonb_build_object('itemId', pg_temp.id('99'), 'name', 'ชาเย็น', 'qty', 1, 'unitPrice', 50))), 'needs_review:order_refused,total_differs', 'an item that never arrived');
select is(pg_temp.sync('5', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('itemId', pg_temp.id('25'), 'name', 'ข้าว', 'qty', 1, 'unitPrice', 100)))),
  'needs_review:table_changed', 'the same total for other items is still a change');
select is(pg_temp.sync('6', '{"amount": 50, "tendered": 50}'), 'needs_review:total_differs', 'too little cash');
select is(pg_temp.sync('7', jsonb_build_object('sessionId', pg_temp.id('77'), 'label', 'กลับบ้าน #0077', 'lines',
  jsonb_build_array(jsonb_build_object('itemId', pg_temp.id('98'), 'name', 'ข้าวกล่อง', 'qty', 2, 'unitPrice', 50)))), 'needs_review:table_missing', 'a counter order that never arrived');
select is(pg_temp.sync('8', jsonb_build_object('drawerId', pg_temp.id('d9'))), 'needs_review:drawer_closed', 'a drawer we don''t know');
reset role;
update public.branches set settings = settings || '{"paymentMethods": ["card"]}' where id = pg_temp.id('b0');
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sync('9'), 'needs_review:refused', 'a checkout rule that refuses it');
reset role;
update public.branches set settings = settings - 'paymentMethods' where id = pg_temp.id('b0');
select isnt((select problem from public.offline_payments where id = pg_temp.id('59')), null, 'with its message');
select is((select count(*)::int from public.payments where branch_id = pg_temp.id('b0')), 2, 'none of these became a payment');
select ok(exists (select 1 from public.notifications where user_id = pg_temp.id('a1') and kind = 'offline_payment'), 'the manager was told');
select ok(not exists (select 1 from public.notifications where user_id = pg_temp.id('c0') and kind = 'offline_payment'), 'the cashier not');

-- The manager decides ----------------------------------------------------------------------------------------
select pg_temp.login(pg_temp.id('a1'));
select is((select count(*)::int from jsonb_array_elements(public.branch_offline_payments(pg_temp.id('b0'))) r where r ->> 'status' = 'needs_review'), 8, 'a manager sees all eight');
select throws_ok($$ select public.resolve_offline_payment(pg_temp.id('61'), 'accept') $$, 'P0001', null, 'a table paid elsewhere can''t be sold again');
select throws_ok($$ select public.resolve_offline_payment(pg_temp.id('61'), 'handled', ' ') $$, 'P0001', null, 'handled needs a reason');
select is(public.resolve_offline_payment(pg_temp.id('61'), 'handled', 'คืนเงินลูกค้าแล้ว') ->> 'status', 'handled', 'given back');
select is(public.resolve_offline_payment(pg_temp.id('61'), 'handled', 'อีกครั้ง') ->> 'status', 'handled', 'a retry is fine');
select throws_ok($$ select public.resolve_offline_payment(pg_temp.id('61'), 'accept') $$, 'PT409', null, 'changing the decision is not');
select is(public.resolve_offline_payment(pg_temp.id('53'), 'accept') ->> 'status', 'accepted', 'short by 17.70, the rest stays owed');
select is((select b.status || ' ' || (b.total - p.amount) from public.bills b join public.payments p on p.bill_id = b.id where p.id = pg_temp.id('53')), 'open 17.70', 'on an open bill');
select is(public.resolve_offline_payment(pg_temp.id('56'), 'accept', null, 'discount') ->> 'serverTotal', '50.00', 'or is let go as a discount');
select is((select status::text from public.table_sessions where id = pg_temp.id('06')), 'closed', 'which closes the table');
select is(public.resolve_offline_payment(pg_temp.id('54'), 'accept') ->> 'serverTotal', '176.55', 'a refused item is sold as the device had it');
select is(public.resolve_offline_payment(pg_temp.id('57'), 'accept') ->> 'serverTotal', '117.70', 'so is a whole counter order');
reset role;
-- More cash than the bill: the rest is money in.
update public.offline_payments set amount = 120 where id = pg_temp.id('55');
select pg_temp.login(pg_temp.id('a1'));
select lives_ok($$ select public.resolve_offline_payment(pg_temp.id('55'), 'accept') $$, 'too much cash is accepted');
select is((select m.kind || ' ' || m.amount from public.cash_movements m), 'pay_in 2.30', 'the extra is recorded as money in');

-- A closed day keeps its figures ------------------------------------------------------------------------------
create temp table closing as select public.close_day(pg_temp.id('b0'), null, 1000) as id;
reset role;
update public.day_closes set closed_at = now() - interval '10 minutes' where id = (select id from closing);
update public.cash_drawer_sessions set closed_at = now() - interval '10 minutes' where id = pg_temp.id('d0');
-- (One transaction: the sales before the close need an earlier time by hand.)
update public.payments set confirmed_at = now() - interval '20 minutes' where branch_id = pg_temp.id('b0');
create temp table before as select to_jsonb(c) as c, (select to_jsonb(d) from public.cash_drawer_sessions d where d.id = pg_temp.id('d0')) as d from public.day_closes c where c.id = (select id from closing);
insert into public.cash_drawer_sessions (id, tenant_id, branch_id, opening_float, opened_by, opened_at) values
  (pg_temp.id('d1'), pg_temp.id('f0'), pg_temp.id('b0'), 500, pg_temp.id('a1'), now() - interval '5 minutes');
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sync('0'), 'needs_review:drawer_closed,day_closed', 'cash taken before the close waits');
select pg_temp.login(pg_temp.id('a1'));
select is(public.resolve_offline_payment(pg_temp.id('50'), 'accept') ->> 'status', 'accepted', 'and can be accepted');
reset role;
select is((select expected from app.drawer_cash(pg_temp.id('d1'))), 500.00, 'without being expected in the new drawer: the old count had it');
select is((select to_jsonb(c) from public.day_closes c where c.id = (select id from closing)), (select c from before), 'the closed day is as it was');
select is((select to_jsonb(d) from public.cash_drawer_sessions d where d.id = pg_temp.id('d0')), (select d from before), 'and so is its drawer');

-- The snapshot has the same lines as the bill: a buffet with a discounted, half-billed table --------------------
insert into public.buffet_packages (id, tenant_id, name, price_adult, price_child, rules) values
  (pg_temp.id('bf'), pg_temp.id('f0'), 'บุฟเฟต์', 299, 149.50, '{"overtime_fee_per_15min": 20}');
insert into public.discount_presets (id, tenant_id, name, kind, value) values (pg_temp.id('dd'), pg_temp.id('f0'), 'ลด 10%', 'percent', 10);
insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, guests_child, buffet_package_id, due_at) values
  (pg_temp.id('b9'), pg_temp.id('f0'), pg_temp.id('b0'), 'BF', 2, 1, pg_temp.id('bf'), now() + interval '1 hour');
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values
  (pg_temp.id('b8'), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('b9'), 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status) values
  (pg_temp.id('b7'), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('b8'), 'น้ำ', 3, 25, 'served');
create function pg_temp.snap_sum() returns numeric language sql as $$
  select (select sum((l ->> 'amount')::numeric) from jsonb_array_elements(t -> 'lines') l)
    from jsonb_array_elements(public.offline_cash_snapshot(pg_temp.id('b0')) -> 'tables') t where t ->> 'label' = 'BF'
$$;
grant execute on function pg_temp.snap_sum() to authenticated;
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.snap_sum(), 822.50, 'heads and items before any bill');
create temp table bf as select public.prepare_session_bill(pg_temp.id('b9')) as id;
select public.apply_discount_preset((select id from bf), pg_temp.id('dd'));
select is(pg_temp.snap_sum(), (select subtotal from public.bills where id = (select id from bf)), 'the same once it is billed');
select is((select t -> 'discount' -> 'preset' ->> 'value' from jsonb_array_elements(public.offline_cash_snapshot(pg_temp.id('b0')) -> 'tables') t where t ->> 'label' = 'BF')::numeric, 10::numeric, 'with the discount on it');
select ok((select (t -> 'buffet' ->> 'overtime')::boolean from jsonb_array_elements(public.offline_cash_snapshot(pg_temp.id('b0')) -> 'tables') t where t ->> 'label' = 'BF'), 'and that time may cost extra');
reset role;
select ok(not has_function_privilege('anon', 'public.sync_offline_payment(jsonb)', 'execute'), 'not for anon');
select * from finish();
rollback;
