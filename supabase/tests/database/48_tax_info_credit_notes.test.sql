-- pgTAP: shop tax details (who, checks, open bills, VAT on and off) and credit notes
-- (who, limits, numbers, VAT parity, drawer, day totals, closed days, immutability).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000480a0', 'owner48@shop.test'),
  ('00000000-0000-0000-0000-0000000480a1', 'manager48@shop.test'),
  ('00000000-0000-0000-0000-0000000480a3', 'brand48@shop.test'),
  ('00000000-0000-0000-0000-0000000480c0', 'cashier48@shop.test'),
  ('00000000-0000-0000-0000-0000000480c1', 'cashier48b@shop.test'),
  ('00000000-0000-0000-0000-0000000480a2', 'other48@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000480f0', 'ร้านทดสอบ 48', 'shop-fortyeight', 'growth', '00000000-0000-0000-0000-0000000480a0'),
  ('00000000-0000-0000-0000-0000000480f1', 'ร้านอื่น 48', 'other-fortyeight', 'growth', '00000000-0000-0000-0000-0000000480a2');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('00000000-0000-0000-0000-0000000480b0', '00000000-0000-0000-0000-0000000480f0', 'สาขาหนึ่ง', 'ONE', '{"payment":{"promptPayId":"0810000048"}}'),
  ('00000000-0000-0000-0000-0000000480b1', '00000000-0000-0000-0000-0000000480f0', 'สาขาสอง', 'TWO', '{}'),
  ('00000000-0000-0000-0000-0000000480b9', '00000000-0000-0000-0000-0000000480f1', 'สาขาอื่น', 'OTH', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000480f0', '00000000-0000-0000-0000-0000000480a3', 'brand_manager', null),
  ('00000000-0000-0000-0000-0000000480f0', '00000000-0000-0000-0000-0000000480a1', 'branch_manager', '00000000-0000-0000-0000-0000000480b0'),
  ('00000000-0000-0000-0000-0000000480f0', '00000000-0000-0000-0000-0000000480c0', 'cashier', '00000000-0000-0000-0000-0000000480b0');
insert into public.menu_items (id, tenant_id, name, price) values
  ('00000000-0000-0000-0000-0000000480e1', '00000000-0000-0000-0000-0000000480f0', 'ข้าวมันไก่', 107);

-- A takeaway bill of 2 x 107 = 214 baht.
create function pg_temp.bill() returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000480f0', 'branch_id', '00000000-0000-0000-0000-0000000480b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000480e1', 'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(o);
end $$;
create function pg_temp.pay(p_bill uuid, p_method public.payment_method default 'cash') returns void language plpgsql as $$
begin
  perform public.record_payment(gen_random_uuid(), p_bill, p_method, (select total from public.bills where id = p_bill));
end $$;
create function pg_temp.info(p_reg boolean, p_address text default '1 ถนนหนึ่ง', p_tax text default '0105555123450') returns jsonb language sql as $$
  select jsonb_build_object('vatRegistered', p_reg, 'legalName', 'บริษัท ทดสอบ จำกัด', 'taxId', p_tax, 'branches', jsonb_build_array(
    jsonb_build_object('id', '00000000-0000-0000-0000-0000000480b0', 'branchCode', '00001', 'address', p_address)))
$$;
create function pg_temp.buyer() returns jsonb language sql as $$
  select '{"name":"ลูกค้า จำกัด","taxId":"1101700230708","address":"2 ถนนสอง"}'::jsonb
$$;
grant execute on function pg_temp.bill(), pg_temp.pay(uuid, public.payment_method), pg_temp.info(boolean, text, text), pg_temp.buyer() to authenticated;
create temp table v (k text primary key, id uuid, j jsonb);
grant all on v to authenticated;

-- ---------------------------------------------------------------------------
-- Tax details: who
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000480a2');
select throws_ok($$ select public.tax_info('00000000-0000-0000-0000-0000000480f0') $$, 'PT404', null, 'another shop sees nothing');
select throws_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true)) $$, 'PT404', null, 'and changes nothing');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
select throws_ok($$ select public.tax_info('00000000-0000-0000-0000-0000000480f0') $$, 'PT404', null, 'a cashier has no tax page');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a3');
select is(public.tax_info('00000000-0000-0000-0000-0000000480f0') ->> 'canEdit', 'false', 'a brand manager may look');
select throws_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true)) $$, 'PT403', null, 'but not save');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select throws_ok($$ update public.branches set settings = jsonb_set(settings, '{tax}', '{"address":"x"}') where id = '00000000-0000-0000-0000-0000000480b0' $$,
  'PT403', null, 'the tax address is not written directly');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select throws_ok($$ update public.tenants set vat_registered = true where id = '00000000-0000-0000-0000-0000000480f0' $$, '42501', null, 'nor is VAT registration');
select is((public.tax_info('00000000-0000-0000-0000-0000000480f0') -> 'branches' -> 0 -> 'missing'), '["vat", "legalName", "taxId", "address", "branchCode"]'::jsonb, 'the page lists what is missing');
select throws_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', '{"legalName":"x"}') $$, 'P0001', null, 'yes or no to VAT is needed');
select throws_like($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true, 'x', '0105555123451')) $$, '%ไม่ถูกต้อง%', 'the check digit is checked');
select throws_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true, 'x', '')) $$, 'P0001', null, 'a registered shop needs its tax id');
select throws_like($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', jsonb_set(pg_temp.info(true), '{branches,0,branchCode}', '"12"')) $$, '%5 หลัก%', 'branch numbers have 5 digits');
select throws_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', jsonb_set(pg_temp.info(true), '{branches,0,id}', '"00000000-0000-0000-0000-0000000480b9"')) $$, 'PT404', null, 'only branches of this shop');

-- ---------------------------------------------------------------------------
-- VAT off and on, and open bills
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(false)) $$, 'the shop says it is not registered');
select is((select array_agg(settings -> 'billing' ->> 'vatMode' order by code) from public.branches where tenant_id = '00000000-0000-0000-0000-0000000480f0'),
  array['none', 'none'], 'then no branch charges VAT');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select throws_like($$ update public.branches set settings = jsonb_set(settings, '{billing,vatMode}', '"exclusive"') where id = '00000000-0000-0000-0000-0000000480b0' $$,
  '%ไม่ได้จด VAT%', 'and none can start');
select pg_temp.logout();
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000480b2', '00000000-0000-0000-0000-0000000480f0', 'สาขาสาม', 'THR');
select is((select settings -> 'billing' ->> 'vatMode' from public.branches where id = '00000000-0000-0000-0000-0000000480b2'), 'none', 'nor a new branch');

select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
insert into v (k, id) values ('novat', pg_temp.bill());
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select throws_like($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true)) $$, '%1 บิล%', 'VAT cannot change under an open bill');
select lives_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(false, '')) $$, 'other details can');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
select pg_temp.pay((select id from v where k = 'novat'), 'transfer');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select public.confirm_payment(id, true) from public.payments where bill_id = (select id from v where k = 'novat') and status = 'pending';
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select lives_ok($$ select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true, '')) $$, 'with bills closed it can');
select is((select (vat, total)::text from public.bills where id = (select id from v where k = 'novat')), '(0.00,214.00)', 'the closed bill keeps no VAT');
select is((select (settings -> 'billing' ->> 'vatMode', settings -> 'payment' ->> 'promptPayId')::text from public.branches where id = '00000000-0000-0000-0000-0000000480b0'),
  '(inclusive,0810000048)', 'branches charge VAT again; other settings stay');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Issuing needs the details, and keeps a copy of them
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select lives_ok($$ select public.open_cash_drawer('00000000-0000-0000-0000-0000000480b0', 1000) $$, 'the drawer opens with 1,000');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
insert into v (k, id) values ('a', pg_temp.bill()), ('b', pg_temp.bill());
select pg_temp.pay((select id from v where k = 'a'));
select pg_temp.pay((select id from v where k = 'b'));
select throws_like($$ select public.issue_tax_invoice((select id from v where k = 'a'), pg_temp.buyer()) $$, '%ที่อยู่สาขา%เมนู%ข้อมูลภาษี%', 'refused, saying what is missing and where to fill it in');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true));
select is((select b -> 'missing' from jsonb_array_elements(public.tax_info('00000000-0000-0000-0000-0000000480f0') -> 'branches') b where b ->> 'name' = 'สาขาหนึ่ง'), '[]'::jsonb, 'nothing missing now');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
select throws_like($$ select public.issue_tax_invoice((select id from v where k = 'novat'), pg_temp.buyer()) $$, '%ไม่ได้คิด VAT%', 'a bill without VAT gets no tax invoice');
insert into v (k, j) values ('inv', public.issue_tax_invoice((select id from v where k = 'a'), pg_temp.buyer()));
select is((select (j ->> 'vat_mode', (j ->> 'vat_rate')::numeric, (j ->> 'vat')::numeric)::text from v where k = 'inv'), '(inclusive,0.0700,14.00)', 'the invoice has the VAT mode and rate');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', pg_temp.info(true, '99 ที่ใหม่'));
select is((select seller ->> 'address' from public.tax_invoices where bill_id = (select id from v where k = 'a')), '1 ถนนหนึ่ง', 'moving later does not change the invoice');
select pg_temp.logout();
select throws_ok($$ update public.tax_invoices set total = 1 $$, 'P0001', null, 'an issued invoice never changes');

-- ---------------------------------------------------------------------------
-- Credit notes: who and how much
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
select throws_ok($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 50, 'x', 'cash') $$, 'PT403', null, 'a cashier cannot');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a2');
select throws_ok($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 50, 'x', 'cash') $$, 'PT404', null, 'another shop does not see the bill');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select throws_like($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'b'), 50, 'x', 'cash') $$, '%ยังไม่มีใบกำกับภาษี%', 'only against an invoice');
select throws_ok($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 50, ' ', 'cash') $$, 'P0001', 'ระบุเหตุผลที่ลดหนี้', 'with a reason');
select throws_ok($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 0, 'x', 'cash') $$, 'P0001', null, 'more than nothing');
select throws_ok($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 1.001, 'x', 'cash') $$, 'P0001', null, 'in whole satang');
select throws_like($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 214.01, 'x', 'cash') $$, '%214.00%', 'and no more than the invoice');
select throws_like($$ select public.void_bill((select id from v where k = 'a'), 'x') $$, '%ใบลดหนี้%', 'an invoiced bill still cannot be cancelled');

insert into v (k, id) values ('n1', gen_random_uuid());
select lives_ok($$ insert into v (k, j) values ('cn1', public.issue_credit_note((select id from v where k = 'n1'), (select id from v where k = 'a'), 50, 'คิดเกิน', 'cash')) $$, 'the manager credits 50 in cash');
-- Same cases as credit-note.test.ts.
select is((select ((j ->> 'original_value')::numeric, (j ->> 'correct_value')::numeric, (j ->> 'difference')::numeric, (j ->> 'vat')::numeric, (j ->> 'total')::numeric)::text from v where k = 'cn1'),
  '(200.00,153.27,46.73,3.27,50.00)', 'original, correct, difference and VAT');
select is((select j ->> 'invoice_number' from v where k = 'cn1'), (select j ->> 'number' from v where k = 'inv'), 'refers to the invoice');
select is((select j -> 'seller' ->> 'address' from v where k = 'cn1'), '1 ถนนหนึ่ง', 'seller as on the invoice');
select is(public.issue_credit_note((select id from v where k = 'n1'), (select id from v where k = 'a'), 50, 'คิดเกิน', 'cash') ->> 'number',
  (select j ->> 'number' from v where k = 'cn1'), 'a retried request returns the same note');
select is((select count(*)::int from public.cash_movements where branch_id = '00000000-0000-0000-0000-0000000480b0'), 1, 'and pays out once');
select is(((public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 33.33, 'คิดเกิน', 'transfer')) ->> 'vat')::numeric, 2.18, 'the second note splits on running totals');
select throws_like($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 130.68, 'x', 'card') $$, '%130.67%', 'never over the invoice in total');
insert into v (k, j) values ('cn3', public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'a'), 130.67, 'คืนที่เหลือ', 'promptpay'));
select alike((select j ->> 'number' from v where k = 'cn3'), 'CN-ONE-____-00003', 'numbers run on; refused notes used none');
select is((select (j ->> 'correct_value')::numeric from v where k = 'cn3'), 0.00, 'nothing is left');
select is((select (sum(vat), sum(difference))::text from public.credit_notes where bill_id = (select id from v where k = 'a')), '(14.00,200.00)', 'the notes add up to the invoice');
select is(jsonb_path_query_first(public.branch_day_bills('00000000-0000-0000-0000-0000000480b0'), '$[*] ? (@.taxInvoice == true).credited')::text, '214.00', 'the day''s bills show what was credited');

-- ---------------------------------------------------------------------------
-- Money: drawer, day totals, dashboards, closed days
-- ---------------------------------------------------------------------------
insert into v (k, j) values ('st', public.day_close_status('00000000-0000-0000-0000-0000000480b0'));
select is((select ((j -> 'drawer' ->> 'cashSales')::numeric, (j -> 'drawer' ->> 'cashRefunds')::numeric, (j -> 'drawer' ->> 'payOuts')::numeric)::text from v where k = 'st'),
  '(428.00,0,50.00)', 'only the cash refund leaves the drawer, once');
select is((select ((j -> 'totals' -> 'byMethod' ->> 'cash')::numeric, (j -> 'totals' -> 'byMethod' ->> 'transfer')::numeric, (j -> 'totals' -> 'byMethod' ->> 'promptpay')::numeric,
                   (j -> 'totals' ->> 'paymentsTotal')::numeric)::text from v where k = 'st'),
  '(378.00,180.67,-130.67,428.00)', 'refunds come off each method on the day');
select is((select ((j -> 'totals' ->> 'creditNotesCount')::int, (j -> 'totals' ->> 'creditNotesTotal')::numeric, (j -> 'totals' ->> 'billsCount')::int)::text from v where k = 'st'),
  '(3,214.00,3)', 'and show on their own');
select is((public.branch_today('00000000-0000-0000-0000-0000000480b0') ->> 'sales')::numeric, 428.00, 'today''s sales are net of them');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select is((select ((b ->> 'sales_today')::numeric, (b ->> 'bills_period')::int)::text from jsonb_array_elements(public.brand_overview('00000000-0000-0000-0000-0000000480f0') -> 'branches') b where b ->> 'code' = 'ONE'),
  '(428.00,3)', 'the owner''s overview too, without counting them as bills');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000480a0' and kind = 'credit_note'), 3, 'the owner is told each time');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000480c0');
select public.issue_tax_invoice((select id from v where k = 'b'), pg_temp.buyer()) is not null;
select throws_ok($$ insert into public.credit_notes (id) values (gen_random_uuid()) $$, '42501', null, 'notes are not written directly');
select throws_ok($$ select * from public.credit_note_counters $$, '42501', null, 'counters are private');
select pg_temp.logout();
select throws_ok($$ delete from public.credit_notes $$, 'P0001', null, 'an issued note never goes away');

select pg_temp.login('00000000-0000-0000-0000-0000000480a1');
select public.close_cash_drawer('00000000-0000-0000-0000-0000000480b0', 1378);
select is((select (expected_cash, difference)::text from public.cash_drawer_sessions where branch_id = '00000000-0000-0000-0000-0000000480b0'), '(1378.00,0.00)', 'the count matches: 1000 + 428 - 50');
select throws_like($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'b'), 10, 'x', 'cash') $$, '%เปิดลิ้นชัก%', 'cash needs an open drawer');
select lives_ok($$ select public.close_day('00000000-0000-0000-0000-0000000480b0') $$, 'the day closes');
select is((select ((c ->> 'creditNotesCount')::int, (c ->> 'creditNotesTotal')::numeric, (c ->> 'paymentsTotal')::numeric)::text from jsonb_array_elements(public.day_close_history('00000000-0000-0000-0000-0000000480b0')) c),
  '(3,214.00,428.00)', 'the close keeps the refunds');
select throws_like($$ select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'b'), 10, 'x', 'transfer') $$, '%ปิดรอบวันนี้แล้ว%', 'a closed day takes no new note');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Refund of an older bill counts today; staff do not see old bills through it
-- ---------------------------------------------------------------------------
insert into public.bills (id, tenant_id, branch_id, status, subtotal, vat, total, opened_at, closed_at) values
  ('00000000-0000-0000-0000-000000048001', '00000000-0000-0000-0000-0000000480f0', '00000000-0000-0000-0000-0000000480b1', 'paid', 107, 7, 107, now() - interval '3 days', now() - interval '3 days');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000480f0', '00000000-0000-0000-0000-0000000480c1', 'cashier', '00000000-0000-0000-0000-0000000480b1');
select pg_temp.login('00000000-0000-0000-0000-0000000480a0');
select public.set_tax_info('00000000-0000-0000-0000-0000000480f0', jsonb_set(jsonb_set(pg_temp.info(true), '{branches,0,id}', '"00000000-0000-0000-0000-0000000480b1"'), '{branches,0,branchCode}', '"00002"'));
select alike(public.issue_tax_invoice('00000000-0000-0000-0000-000000048001', pg_temp.buyer()) ->> 'number', 'TI-TWO-____-00001', 'the owner invoices an older bill');
select alike(public.issue_credit_note(gen_random_uuid(), '00000000-0000-0000-0000-000000048001', 107, 'คืนทั้งบิล', 'transfer') ->> 'number', 'CN-TWO-____-00001', 'each branch has its own series');
select is((public.day_close_status('00000000-0000-0000-0000-0000000480b1') -> 'totals' ->> 'paymentsTotal')::numeric, -107.00, 'the refund counts today');
select is((select count(*)::int from public.credit_notes where branch_id = '00000000-0000-0000-0000-0000000480b1'), 1, 'the owner sees it');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000480c1');
select is((select count(*)::int from public.credit_notes where branch_id = '00000000-0000-0000-0000-0000000480b1'), 0, 'a cashier does not, as with the old bill');
select pg_temp.logout();

select * from finish();
rollback;
