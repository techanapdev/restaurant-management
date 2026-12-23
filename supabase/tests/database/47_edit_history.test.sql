-- pgTAP: the edit history. Real actions by real roles end up as the right kind of
-- change with the right person, routine work stays out, private columns never
-- leave the database, and paging and filters agree.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create function pg_temp.id(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000470' || p)::uuid $$;
create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
-- Ends a step. A real action is its own transaction with its own time; here everything
-- shares one, so each step's rows get a time of their own.
create sequence pg_temp.steps;
create function pg_temp.done() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  update public.audit_log set at = now() - interval '1 hour' + (select nextval('pg_temp.steps')) * interval '1 second' where at = now();
end $$;
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Asia/Bangkok')::date $$;
create function pg_temp.hist(p_events text[] default null, p_branch uuid default null, p_person uuid default null) returns jsonb language sql stable as $$
  select public.edit_history(pg_temp.id('f0'), pg_temp.today() - 1, pg_temp.today(), p_branch, p_person, p_events, null, 100) -> 'rows' $$;
create temp table v (k text primary key, id uuid);
grant all on v to authenticated;
grant execute on function pg_temp.id(text), pg_temp.login(text), pg_temp.today(), pg_temp.hist(text[], uuid, uuid) to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  (pg_temp.id('a0'), 'owner47@shop.test', '{"display_name": "เจ้าของ 47"}'),
  (pg_temp.id('a1'), 'pin-' || pg_temp.id('a1') || '@pin.local', '{"display_name": "พีไอเอ็น"}'),
  (pg_temp.id('a2'), 'area47@shop.test', '{}'),
  (pg_temp.id('c0'), 'cashier47@shop.test', '{"display_name": "แคชเชียร์ 47"}'),
  (pg_temp.id('d0'), 'other47@shop.test', '{}');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, vat_registered, tax_id, legal_name) values
  (pg_temp.id('f0'), 'ร้าน 47', 'shop-47', 'growth', pg_temp.id('a0'), true, '0105536000011', 'ร้าน 47'),
  (pg_temp.id('f1'), 'ร้านอื่น 47', 'other-47', 'growth', pg_temp.id('d0'), false, null, null);
insert into public.branches (id, tenant_id, name, code, settings) values
  (pg_temp.id('b0'), pg_temp.id('f0'), 'หลัก', 'ONE', '{"tax": {"address": "กรุงเทพ", "branchCode": "00000"}, "billing": {"vatMode": "inclusive", "vatRate": 0.07, "serviceChargeRate": 0}}'),
  (pg_temp.id('b1'), pg_temp.id('f0'), 'สอง', 'TWO', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  (pg_temp.id('f0'), pg_temp.id('a2'), 'area_manager', pg_temp.id('b0')),
  (pg_temp.id('f0'), pg_temp.id('c0'), 'cashier', pg_temp.id('b0'));
insert into public.menu_items (id, tenant_id, name, price) values
  (pg_temp.id('e1'), pg_temp.id('f0'), 'ข้าวมันไก่', 100), (pg_temp.id('e2'), pg_temp.id('f0'), 'น้ำเปล่า', 20);
insert into public.discount_presets (id, tenant_id, name, kind, value) values (pg_temp.id('e5'), pg_temp.id('f0'), 'ลด 10%', 'percent', 10);
insert into public.buffet_packages (id, tenant_id, name, price_adult, created_at) values (pg_temp.id('e8'), pg_temp.id('f0'), 'ชาบู', 299, now() - interval '1 day');
select pg_temp.done();
-- Setting the shop up is not what this test is about.
delete from public.audit_log where tenant_id in (pg_temp.id('f0'), pg_temp.id('f1'));

create function pg_temp.order_bill(p_key text) returns void language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', pg_temp.id('f0'), 'branch_id', pg_temp.id('b0'), 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', pg_temp.id('e1'), 'name', 'x', 'qty', 2, 'unit_price', 1, 'note', 'แพ้กุ้ง')))));
  insert into v values (p_key || '-order', o), (p_key, public.prepare_session_bill(o));
end $$;
create function pg_temp.pay(p_key text, p_method public.payment_method default 'cash') returns void language sql as $$
  select public.record_payment(gen_random_uuid(), (select id from v where k = p_key), p_method, (select total from public.bills where id = (select id from v where k = p_key)), 'SLIP-SECRET')
$$;
grant execute on function pg_temp.order_bill(text), pg_temp.pay(text, public.payment_method) to authenticated;

-- ---------------------------------------------------------------------------
-- A normal day, by the cashier: nothing to show
-- ---------------------------------------------------------------------------
select pg_temp.login('c0');
select pg_temp.order_bill('plain'); select pg_temp.pay('plain'); select pg_temp.done();
select pg_temp.login('a0');
select is(jsonb_array_length(pg_temp.hist()), 0, 'orders and normal payments are not in the history');
select pg_temp.done();

-- ---------------------------------------------------------------------------
-- PIN staff: the real person is recorded, through the functions and direct writes
-- ---------------------------------------------------------------------------
select pg_temp.login('a0');
select public.add_pin_staff(pg_temp.id('b0'), pg_temp.id('a1'), 'branch_manager', '407126');
select pg_temp.done();
select pg_temp.login('a1'); select public.open_cash_drawer(pg_temp.id('b0'), 500); select pg_temp.done();
select pg_temp.login('a1'); select public.void_bill((select id from v where k = 'plain'), 'ผิดโต๊ะ', 'cash'); select pg_temp.done();
select pg_temp.login('c0'); select pg_temp.order_bill('two'); select pg_temp.done();
select pg_temp.login('a1');
update public.order_items set status = 'voided', void_reason = 'ลูกค้าเปลี่ยนใจ' where order_id = (select id from v where k = 'two-order');
select pg_temp.done();

select pg_temp.login('a0');
select is(pg_temp.hist('{bill_voided}') #>> '{0,actorName}', 'พีไอเอ็น', 'a bill cancelled through void_bill carries the PIN person''s name');
select is(pg_temp.hist('{bill_voided}') #>> '{0,actorId}', pg_temp.id('a1')::text, 'and account');
select is(pg_temp.hist('{bill_voided}') #>> '{0,reason}', 'ผิดโต๊ะ', 'the reason');
select is((pg_temp.hist('{bill_voided}') #>> '{0,amount}')::numeric, 200::numeric, 'the amount');
select is(pg_temp.hist('{bill_voided}') #>> '{0,billId}', (select id::text from v where k = 'plain'), 'the bill');
select ok(pg_temp.hist('{bill_voided}') #>> '{0,tableLabel}' is not null and pg_temp.hist('{bill_voided}') #>> '{0,branchName}' = 'หลัก', 'where it was');
select is(pg_temp.hist('{bill_voided}') #> '{0,before}', '{"status": "paid", "void_reason": null, "refund_method": null}'::jsonb, 'before: only fields that changed');
select is(pg_temp.hist('{bill_voided}') #> '{0,after}', '{"status": "voided", "void_reason": "ผิดโต๊ะ", "refund_method": "cash"}'::jsonb, 'after: the same, and no ids');
select is(pg_temp.hist('{item_voided}') #>> '{0,actorName}', 'พีไอเอ็น', 'an item cancelled by a direct update carries the name too');
select is(pg_temp.hist('{item_voided}') #>> '{0,subject}' || ' ' || (pg_temp.hist('{item_voided}') #>> '{0,qty}') || ' ' || (pg_temp.hist('{item_voided}') #>> '{0,amount}')::numeric::int,
  'ข้าวมันไก่ 2 200', 'with the dish, quantity and value');
select is(pg_temp.hist('{staff_role}') #>> '{0,actorName}' || '/' || (pg_temp.hist('{staff_role}') #>> '{0,subject}') || '/' || (pg_temp.hist('{staff_role}') #>> '{0,roleName}'),
  'เจ้าของ 47/พีไอเอ็น/ผู้จัดการสาขา', 'who gave whom which role');
select pg_temp.done();

-- ---------------------------------------------------------------------------
-- Discounts
-- ---------------------------------------------------------------------------
select pg_temp.login('c0'); select pg_temp.order_bill('disc'); select pg_temp.done();
select pg_temp.login('c0'); select public.apply_discount_preset((select id from v where k = 'disc'), pg_temp.id('e5')); select pg_temp.done();
select pg_temp.login('a0');
select is(jsonb_array_length(pg_temp.hist('{discount}')), 1, 'one entry for a preset, though the bill is written twice');
select is((pg_temp.hist('{discount}') #>> '{0,before,discount}')::numeric::text || '>' || (pg_temp.hist('{discount}') #>> '{0,after,discount}')::numeric::int, '0.00>20', 'with the final amount');
select is(pg_temp.hist('{discount}') #>> '{0,reason}', 'ลด 10%', 'and its name');
select pg_temp.done();
select pg_temp.login('c0'); select public.prepare_session_bill((select id from v where k = 'disc-order')); select pg_temp.done();
select pg_temp.login('c0'); insert into v select 'part2', (public.split_bill_evenly((select id from v where k = 'disc'), 2))[2]; select pg_temp.done();
select pg_temp.login('c0'); select public.merge_bills((select id from v where k = 'disc'), (select id from v where k = 'part2')); select pg_temp.done();
select pg_temp.login('a0');
select is(jsonb_array_length(pg_temp.hist('{discount}')), 1, 'recalculating, splitting and merging are not new discounts');
select public.set_bill_discount((select id from v where k = 'disc'), 0, null);
select pg_temp.done();
select pg_temp.login('a0');
select is((pg_temp.hist('{discount}') #>> '{0,before,discount}')::numeric::int || '>' || (pg_temp.hist('{discount}') #>> '{0,after,discount}')::numeric::int
  || ' ' || (pg_temp.hist('{discount}') #>> '{0,amount}')::numeric::int, '20>0 20', 'taking it off shows what was removed');
select pg_temp.done();

-- ---------------------------------------------------------------------------
-- Payments, tax invoice, drawer, prices
-- ---------------------------------------------------------------------------
select pg_temp.login('c0'); select pg_temp.pay('disc', 'transfer'); select pg_temp.done();
select pg_temp.login('a1');
select public.confirm_payment((select id from public.payments where bill_id = (select id from v where k = 'disc')), false); select pg_temp.done();
select pg_temp.login('a1'); select pg_temp.pay('disc'); select pg_temp.done();
select pg_temp.login('c0');
select public.issue_tax_invoice((select id from v where k = 'disc'), '{"name": "ผู้ซื้อลับ", "address": "ที่อยู่ลับ", "taxId": "0105536000011"}'); select pg_temp.done();
select pg_temp.login('a1'); select public.issue_credit_note(gen_random_uuid(), (select id from v where k = 'disc'), 10, 'คิดเกิน', 'transfer'); select pg_temp.done();
select pg_temp.login('a1'); select public.record_cash_movement(gen_random_uuid(), pg_temp.id('b0'), 'pay_in', 50, 'ทอน'); select pg_temp.done();
select pg_temp.login('a1'); select public.record_cash_movement(gen_random_uuid(), pg_temp.id('b0'), 'pay_out', 80, 'ซื้อน้ำแข็ง'); select pg_temp.done();
select pg_temp.login('a1'); select public.close_cash_drawer(pg_temp.id('b0'), 1, null, 'นับแล้ว'); select pg_temp.done();
select pg_temp.login('a0'); update public.menu_items set price = 120 where id = pg_temp.id('e1'); select pg_temp.done();
select pg_temp.login('a0'); update public.menu_items set description = 'อร่อย' where id = pg_temp.id('e1'); select pg_temp.done();
select pg_temp.login('a0');
select is((pg_temp.hist('{credit_note}') #>> '{0,amount}')::numeric::int || ' ' || (pg_temp.hist('{credit_note}') #>> '{0,reason}') || ' ' || (pg_temp.hist('{credit_note}') #>> '{0,after,refund_method}'), '10 คิดเกิน transfer', 'a credit note shows its amount, reason and how it was refunded');
insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price) values (pg_temp.id('f0'), pg_temp.id('b1'), pg_temp.id('e2'), 25); select pg_temp.done();
select pg_temp.login('a0');
select public.save_buffet_package(pg_temp.id('f0'), jsonb_build_object('id', pg_temp.id('e8'), 'name', 'ชาบู', 'priceAdult', 199)); select pg_temp.done();
select pg_temp.login('a0'); select public.save_buffet_package(pg_temp.id('f0'), '{"name": "ใหม่", "priceAdult": 399}'); select pg_temp.done();

select pg_temp.login('a0');
select is(pg_temp.hist('{payment_changed}') #>> '{0,after,status}', 'rejected', 'a refused transfer is shown');
select is(jsonb_array_length(pg_temp.hist('{payment_changed}')), 1, 'a normal cash payment is not');
select is(pg_temp.hist('{tax_invoice}') #>> '{0,subject}', (select number from public.tax_invoices where tenant_id = pg_temp.id('f0')), 'a tax invoice by its number');
select is(jsonb_array_length(pg_temp.hist('{cash_out}')) || (pg_temp.hist('{cash_out}') #>> '{0,reason}'), '1ซื้อน้ำแข็ง', 'cash taken out, not cash put in');
select ok((pg_temp.hist('{drawer_difference}') #>> '{0,amount}')::numeric < 0, 'a short drawer');
select is((select string_agg(x ->> 'subject', ',') from jsonb_array_elements(pg_temp.hist('{menu_price}')) x), 'ชาบู,น้ำเปล่า,ข้าวมันไก่',
  'price changes newest first; other menu edits and a new package are not');
select is(pg_temp.hist('{menu_price}') #>> '{1,branchName}', 'สอง', 'a branch price names its branch');

-- ---------------------------------------------------------------------------
-- Nothing private
-- ---------------------------------------------------------------------------
select ok(pg_temp.hist()::text !~ 'ผู้ซื้อลับ|ที่อยู่ลับ|SLIP-SECRET|แพ้กุ้ง|0105536000011|@|pin_hash|customer|_id"', 'no buyers, payment references, kitchen notes, emails or raw ids');

-- ---------------------------------------------------------------------------
-- Filters, paging, summary
-- ---------------------------------------------------------------------------
select is(jsonb_array_length(pg_temp.hist(null, pg_temp.id('b1'))), 1, 'by branch');
select ok((select bool_and(x ->> 'actorId' = pg_temp.id('c0')::text) and count(*) = 2 from jsonb_array_elements(pg_temp.hist(null, null, pg_temp.id('c0'))) x), 'by person');
select is(jsonb_array_length(public.edit_history(pg_temp.id('f0'), pg_temp.today() - 9, pg_temp.today() - 8) -> 'rows'), 0, 'by date');
create function pg_temp.walk() returns text language plpgsql as $$
declare r jsonb; c bigint; out text := '';
begin
  loop
    r := public.edit_history(pg_temp.id('f0'), pg_temp.today() - 1, pg_temp.today(), p_before => c, p_size => 3);
    out := out || coalesce((select string_agg(x ->> 'id', ',' order by o) || ',' from jsonb_array_elements(r -> 'rows') with ordinality t(x, o)), '');
    c := (r ->> 'next')::bigint;
    exit when c is null;
  end loop;
  return out;
end $$;
select is(pg_temp.walk(), (select string_agg(x ->> 'id', ',' order by o) || ',' from jsonb_array_elements(pg_temp.hist()) with ordinality t(x, o)),
  'pages of three add up to the whole list, in order, without repeats');
select is(public.edit_history_summary(pg_temp.id('f0'), pg_temp.today() - 1, pg_temp.today()) - 'people' - 'perPerson',
  '{"voidedBills": 1, "voidedItems": 1, "voidedAmount": 400}'::jsonb, 'the summary counts cancelled bills and items');
select is(public.edit_history_summary(pg_temp.id('f0'), pg_temp.today() - 1, pg_temp.today()) #>> '{perPerson,0,name}', 'พีไอเอ็น', 'per person');
select is((public.edit_history_summary(pg_temp.id('f0'), pg_temp.today() - 1, pg_temp.today(), pg_temp.id('b1')) ->> 'voidedBills')::int, 0, 'and follows the branch filter');
select throws_ok($$ select public.edit_history(pg_temp.id('f0'), pg_temp.today() - 400, pg_temp.today()) $$, 'P0001', null, 'at most a year at a time');

-- ---------------------------------------------------------------------------
-- Who may look
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.edit_history(pg_temp.id('f1'), pg_temp.today(), pg_temp.today()) $$, 'PT403', null, 'not another shop''s history');
select pg_temp.done();
select pg_temp.login('c0');
select throws_ok($$ select pg_temp.hist() $$, 'PT403', null, 'not a cashier');
select throws_ok($$ select public.edit_history_summary(pg_temp.id('f0'), pg_temp.today(), pg_temp.today()) $$, 'PT403', null, 'nor the totals');
select pg_temp.done();
select pg_temp.login('a1');
select throws_ok($$ select pg_temp.hist() $$, 'PT403', null, 'not a branch manager');
select pg_temp.done();
select pg_temp.login('a2');
select throws_ok($$ select pg_temp.hist() $$, 'PT403', null, 'not an area manager: like the audit log itself, it is brand-wide');
select pg_temp.done();
select ok(not has_function_privilege('anon', 'public.edit_history(uuid,date,date,uuid,uuid,text[],bigint,int)', 'execute')
      and not has_function_privilege('anon', 'public.edit_history_summary(uuid,date,date,uuid,uuid)', 'execute'), 'nor someone not signed in');

-- ---------------------------------------------------------------------------
-- The system, and tables added later
-- ---------------------------------------------------------------------------
insert into public.audit_log (tenant_id, action, table_name, row_id, new_data) values
  (pg_temp.id('f0'), 'insert', 'something_new', 'not-a-uuid', '{"secret": "x"}'),
  (pg_temp.id('f0'), 'insert', 'credit_notes', gen_random_uuid()::text, jsonb_build_object('tenant_id', pg_temp.id('f0'), 'number', 'CN-1', 'total', 50, 'buyer', 'ลับ'));
select pg_temp.done();
select pg_temp.login('a0');
select is((select count(*)::int from jsonb_array_elements(pg_temp.hist()) x where x ->> 'table' = 'something_new'), 0, 'an unknown table is left out without failing');
select is(pg_temp.hist('{credit_note}') -> 0 -> 'after', '{"number": "CN-1", "total": 50}'::jsonb, 'a credit note shows its allowed fields');
select ok(pg_temp.hist('{credit_note}') -> 0 -> 'actorName' = 'null'::jsonb, 'no person: the system');
select pg_temp.done();

select * from finish();
rollback;
