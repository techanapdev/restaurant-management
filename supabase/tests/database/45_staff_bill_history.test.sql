-- pgTAP: cashiers, waiters and the kitchen see today's bills and orders only; managers see all.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.id(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000450' || p)::uuid $$;
grant execute on function pg_temp.login(uuid), pg_temp.id(text) to authenticated;

insert into auth.users (id, email) select pg_temp.id(x), x || '45@shop.test' from unnest(array['a0', 'a1', 'c0', 'c1', 'c2']) x;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, vat_registered, tax_id, legal_name)
values (pg_temp.id('f0'), 'ร้าน 45', 'shop-45', 'growth', pg_temp.id('a0'), true, '0105536000011', 'ร้าน 45');
insert into public.branches (id, tenant_id, name, code, settings) values (pg_temp.id('b0'), pg_temp.id('f0'), 'หลัก', 'ONE',
  '{"tax": {"address": "กรุงเทพ"}, "billing": {"vatMode": "inclusive", "vatRate": 0.07, "serviceChargeRate": 0}}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  (pg_temp.id('f0'), pg_temp.id('a1'), 'branch_manager', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c0'), 'cashier', pg_temp.id('b0')),
  (pg_temp.id('f0'), pg_temp.id('c1'), 'waiter', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c2'), 'kitchen', pg_temp.id('b0'));

-- 1: paid just now. 2: paid two days ago. 3: a table open since two days ago with an unpaid bill.
insert into public.table_sessions (id, tenant_id, branch_id, label, status, opened_at, closed_at) values
  (pg_temp.id('01'), pg_temp.id('f0'), pg_temp.id('b0'), 'T1', 'closed', now(), now()),
  (pg_temp.id('02'), pg_temp.id('f0'), pg_temp.id('b0'), 'T2', 'closed', now() - interval '2 days', now() - interval '2 days'),
  (pg_temp.id('03'), pg_temp.id('f0'), pg_temp.id('b0'), 'T3', 'open', now() - interval '2 days', null);
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at, created_at)
select pg_temp.id('1' || i), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('0' || i), 'dine_in', t, t
  from (values (1, now()), (2, now() - interval '2 days'), (3, now() - interval '2 days')) v(i, t);
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price, status, created_at)
select pg_temp.id('2' || i), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('1' || i), 'x', 1, 100, 'served', t
  from (values (1, now()), (2, now() - interval '2 days'), (3, now() - interval '2 days')) v(i, t);
insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, total, opened_at, closed_at) values
  (pg_temp.id('31'), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('01'), 'paid', 100, 100, now(), now()),
  (pg_temp.id('32'), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('02'), 'paid', 100, 100, now() - interval '2 days', now() - interval '2 days'),
  (pg_temp.id('33'), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('03'), 'open', 100, 100, now() - interval '2 days', null);
insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
select pg_temp.id('f0'), pg_temp.id('3' || i), 'x', 1, 100, 100, 'item' from generate_series(1, 3) i;
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status)
select pg_temp.id('4' || i), pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('3' || i), 'cash', 100, 'confirmed' from generate_series(1, 2) i;
insert into public.print_jobs (tenant_id, branch_id, kind, target, payload) values (pg_temp.id('f0'), pg_temp.id('b0'), 'z_report', '{}', '{"text": "ยอดขาย"}');

create function pg_temp.sees(p_table text) returns text language plpgsql as $$
declare r text;
begin
  execute format('select string_agg(right(%I::text, 1), '''' order by %I) from public.%I where tenant_id = pg_temp.id(''f0'')',
    case p_table when 'bill_lines' then 'bill_id' else 'id' end, case p_table when 'bill_lines' then 'bill_id' else 'id' end, p_table) into r;
  return coalesce(r, '');
end $$;
grant execute on function pg_temp.sees(text) to authenticated;

select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sees('bills'), '13', 'a cashier sees today''s bill and the open one');
select is(pg_temp.sees('bill_lines'), '13', 'and their lines');
select is(pg_temp.sees('payments'), '1', 'and their payments');
select is(pg_temp.sees('orders'), '13', 'today''s orders and those of an open table');
select is(pg_temp.sees('order_items'), '13', 'and their items');
select is((select count(*)::int from public.print_jobs), 0, 'no printed reports');
select is(jsonb_array_length(public.branch_day_bills(pg_temp.id('b0'))), 1, 'the day''s list still works');
select throws_ok($$ select public.branch_day_bills(pg_temp.id('b0'), current_date - 2) $$, 'PT403', null, 'but not for an earlier day');
select is(jsonb_array_length(public.session_checkout(pg_temp.id('02')) -> 'bills'), 0, 'an old table''s checkout shows no bill');
select is(jsonb_array_length(public.session_checkout(pg_temp.id('03')) -> 'bills'), 1, 'an open one does');
select throws_ok($$ select public.issue_tax_invoice(pg_temp.id('32'), '{"name": "ก", "address": "ข", "taxId": "0105536000011"}') $$, 'PT403', null, 'an old bill is invoiced by the manager');
select ok(public.issue_tax_invoice(pg_temp.id('31'), '{"name": "ก", "address": "ข", "taxId": "0105536000011"}') ? 'number', 'today''s by the cashier');
select is((select count(*)::int from public.tax_invoices), 1, 'who sees that invoice');

select pg_temp.login(pg_temp.id('c1'));
select is(pg_temp.sees('bills') || '/' || pg_temp.sees('orders'), '13/13', 'the same for a waiter');
select pg_temp.login(pg_temp.id('c2'));
select is(pg_temp.sees('bills') || '/' || pg_temp.sees('order_items'), '/1', 'the kitchen: no bills, today''s dishes');

select pg_temp.login(pg_temp.id('a1'));
select is(pg_temp.sees('bills'), '123', 'a manager sees every bill');
select is(pg_temp.sees('payments'), '12', 'every payment');
select is(pg_temp.sees('orders') || pg_temp.sees('order_items'), '123123', 'every order');
select is((select count(*)::int from public.print_jobs), 1, 'and the print queue');
select is((select string_agg(right(b ->> 'id', 1), '') from jsonb_array_elements(public.branch_day_bills(pg_temp.id('b0'), ((now() - interval '2 days') at time zone 'Asia/Bangkok')::date)) b), '2', 'an earlier day lists that day only');
select ok(public.issue_tax_invoice(pg_temp.id('32'), '{"name": "ก", "address": "ข", "taxId": "0105536000011"}') ? 'number', 'and invoices an old bill');
select pg_temp.login(pg_temp.id('a0'));
select is(pg_temp.sees('bills'), '123', 'so does the owner');
reset role;

-- Shops open past midnight: the last 12 hours stay visible.
update public.bills set closed_at = now() - interval '11 hours' where id = pg_temp.id('32');
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.sees('bills'), '123', 'a bill from 11 hours ago is still there, whatever the date');
reset role;
select ok(not has_function_privilege('anon', 'public.branch_day_bills(uuid, date)', 'execute'), 'not for anon');
select * from finish();
rollback;
