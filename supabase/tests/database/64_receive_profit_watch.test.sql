-- pgTAP: money taken in one step, slips used once, what dishes earn, order lines, and alerts about unusual cancels, discounts and drawers.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create function pg_temp.login(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '64000000-0000-0000-0000-0000000000' || p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
insert into auth.users (id, email) select ('64000000-0000-0000-0000-0000000000' || n)::uuid, n || '@q64.test' from unnest(array['01','02','03','04','05']) n;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('64000000-0000-0000-0000-00000000000a', 'ร้านกำไร', 'q64', 'growth', '64000000-0000-0000-0000-000000000001', 'active'),
  ('64000000-0000-0000-0000-00000000000b', 'ร้านอื่น', 'q64b', 'growth', '64000000-0000-0000-0000-000000000005', 'active');
insert into public.branches (id, tenant_id, name, code) values
  ('64000000-0000-0000-0000-0000000000b1', '64000000-0000-0000-0000-00000000000a', 'B1', 'B1');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-000000000002', 'branch_manager', '64000000-0000-0000-0000-0000000000b1'),
  ('64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-000000000003', 'cashier', '64000000-0000-0000-0000-0000000000b1'),
  ('64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-000000000004', 'waiter', '64000000-0000-0000-0000-0000000000b1');
insert into public.menu_items (id, tenant_id, name, price) values
  ('64000000-0000-0000-0000-0000000000e1', '64000000-0000-0000-0000-00000000000a', 'ข้าวผัด', 107),
  ('64000000-0000-0000-0000-0000000000e2', '64000000-0000-0000-0000-00000000000a', 'ชา', 53.50),
  ('64000000-0000-0000-0000-0000000000e3', '64000000-0000-0000-0000-00000000000a', 'ต้มยำ', 107);
insert into public.ingredients (id, tenant_id, name, unit, unit_cost) values
  ('64000000-0000-0000-0000-0000000000f1', '64000000-0000-0000-0000-00000000000a', 'ข้าว', 'กรัม', 0.05),
  ('64000000-0000-0000-0000-0000000000f2', '64000000-0000-0000-0000-00000000000a', 'กุ้ง', 'กรัม', null);
insert into public.recipe_lines (tenant_id, menu_item_id, ingredient_id, qty) values
  ('64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-0000000000e1', '64000000-0000-0000-0000-0000000000f1', 200),
  ('64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-0000000000e3', '64000000-0000-0000-0000-0000000000f2', 100);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from ids where k = p $$;
/** An open bill of its own with these dishes. */
create function pg_temp.bill(p_key text, p_items text[]) returns void language plpgsql as $$
declare
  s uuid := gen_random_uuid(); o uuid := gen_random_uuid(); b uuid := gen_random_uuid(); i uuid; e text; m public.menu_items;
begin
  insert into public.table_sessions (id, tenant_id, branch_id, label, opened_by)
  values (s, '64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-0000000000b1', p_key, '64000000-0000-0000-0000-000000000003');
  insert into public.orders (id, tenant_id, branch_id, session_id, channel, placed_by, client_created_at)
  values (o, '64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-0000000000b1', s, 'dine_in', '64000000-0000-0000-0000-000000000004', now());
  insert into public.bills (id, tenant_id, branch_id, session_id, opened_by, opened_at)
  values (b, '64000000-0000-0000-0000-00000000000a', '64000000-0000-0000-0000-0000000000b1', s, '64000000-0000-0000-0000-000000000003', now());
  foreach e in array p_items loop
    i := gen_random_uuid();
    select * into m from public.menu_items where id = ('64000000-0000-0000-0000-0000000000' || e)::uuid;
    insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, status)
    values (i, m.tenant_id, '64000000-0000-0000-0000-0000000000b1', o, m.id, m.name, 1, m.price, 'sent');
    insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount)
    values (m.tenant_id, b, i, m.name, 1, m.price, m.price);
  end loop;
  perform app.recalc_bill(b);
  insert into ids values (p_key, b);
end $$;
create function pg_temp.total(p text) returns numeric language sql security definer as $$ select total from public.bills where id = (select v from ids where k = p) $$;
select pg_temp.bill('a', '{e1,e2}'), pg_temp.bill('b', '{e1}'), pg_temp.bill('c', '{e3}'), pg_temp.bill('d', '{e1}'), pg_temp.bill('e', '{e1,e1,e1,e1}');

-- 1. Money that has arrived
select pg_temp.login('04');
select throws_ok(format($$ select public.record_payment(gen_random_uuid(), %L, 'promptpay', 1, null, true) $$, pg_temp.id('a')), null, null, 'waiters do not take money');
select pg_temp.login('02');
select lives_ok(format('select public.set_bill_discount(%L, 16.05, %L)', pg_temp.id('a'), 'ลูกค้าประจำ'), 'a discount of a tenth');
select pg_temp.login('03');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('a'), 'promptpay', pg_temp.total('a'), 'ab 12-34', true) ->> 'billStatus', 'paid', 'seen in the account: paid at once');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('b'), 'promptpay', 7) ->> 'status', 'pending', 'not seen yet: waits as before');
select throws_like(format($$ select public.record_payment(gen_random_uuid(), %L, 'transfer', 100, 'AB1234', true) $$, pg_temp.id('b')), 'สลิปเลขนี้%', 'one slip pays one bill, however it is typed');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('b'), 'card', 50, 'AB1234') ->> 'status', 'confirmed', 'card terminals number their own way');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('b'), 'transfer', 50, 'ZZ9') ->> 'status', 'pending', 'a slip kept waiting');
select lives_ok($$ select public.confirm_payment(p.id, false) from public.payments p where p.reference = 'ZZ9' $$, 'the money never came');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('c'), 'transfer', pg_temp.total('c'), 'ZZ9', true) ->> 'billStatus', 'paid', 'a refused slip number is free again');
reset role;
select is((select confirmed_by from public.payments where bill_id = pg_temp.id('a')), '64000000-0000-0000-0000-000000000003'::uuid, 'who saw the money is kept');

-- 2. What dishes earn
select pg_temp.login('02');
select throws_ok($$ select public.menu_profit('64000000-0000-0000-0000-0000000000b1', current_date - 1, current_date + 1) $$, 'PT403', null, 'recipes are an add-on');
reset role;
insert into public.tenant_terms (tenant_id, plan_key, branch_quota, features, deal_features)
select '64000000-0000-0000-0000-00000000000a', key, branch_quota, features, '{"stock": true}' from public.plans where key = 'growth'
  on conflict (tenant_id) do update set deal_features = '{"stock": true}';
create temp table r as select null::jsonb as j;
grant all on r to authenticated;
select pg_temp.login('02');
update r set j = public.menu_profit('64000000-0000-0000-0000-0000000000b1', current_date - 1, current_date + 1);
create function pg_temp.dish(p text) returns jsonb language sql as $$ select x from r, jsonb_array_elements(j) x where x ->> 'name' = p $$;
select is(jsonb_array_length((select j from r)), 3, 'dishes on paid bills only');
select is((pg_temp.dish('ข้าวผัด') ->> 'qty')::numeric, 1::numeric, 'the unpaid one is not counted');
select is((pg_temp.dish('ข้าวผัด') ->> 'sales')::numeric, 90.00, 'less its share of the discount, and VAT');
select is((pg_temp.dish('ชา') ->> 'sales')::numeric, 45.00, 'so is the other');
select is((pg_temp.dish('ข้าวผัด') ->> 'unitCost')::numeric, 10::numeric, 'its recipe at the latest prices');
select is(pg_temp.dish('ชา') -> 'recipe', 'false'::jsonb, 'no recipe: says so');
select is((pg_temp.dish('ต้มยำ') -> 'recipe', pg_temp.dish('ต้มยำ') -> 'unitCost')::text, ('true'::jsonb, 'null'::jsonb)::text, 'an unpriced ingredient: no cost rather than a wrong one');
select throws_ok($$ select public.menu_profit('64000000-0000-0000-0000-0000000000b1', current_date, current_date - 1) $$, 'P0001', null, 'days in order');
select pg_temp.login('03');
select throws_ok($$ select public.menu_profit('64000000-0000-0000-0000-0000000000b1', current_date, current_date) $$, 'PT404', null, 'cashiers see no reports');
select throws_ok($$ select public.order_lines('64000000-0000-0000-0000-0000000000b1', current_date, current_date) $$, 'PT404', null, 'nor the order file');
select pg_temp.login('05');
select throws_ok($$ select public.order_lines('64000000-0000-0000-0000-0000000000b1', current_date, current_date) $$, 'PT404', null, 'another shop finds nothing');
select pg_temp.login('02');
update r set j = public.order_lines('64000000-0000-0000-0000-0000000000b1', current_date - 1, current_date + 1);
select is(jsonb_array_length((select j -> 'rows' from r)), 9, 'every line, paid or not');
select is((select j -> 'next' from r), 'null'::jsonb, 'all in one go');
select is((select count(*)::int from r, jsonb_array_elements(j -> 'rows') x where x ->> 4 = 'a' and x ->> 13 is not null), 2, 'with table and bill');
select throws_ok($$ select public.order_lines('64000000-0000-0000-0000-0000000000b1', current_date - 31, current_date) $$, 'P0001', null, 'a month at a time');

-- 3. Worth a look
select is(public.branch_watch('64000000-0000-0000-0000-0000000000b1') -> 'settings' ->> 'voidCount', '5', 'on from the start');
select lives_ok($$ select public.set_branch_watch('64000000-0000-0000-0000-0000000000b1', '{"enabled": true, "voidCount": 2, "voidAmount": 5000, "discountAmount": 100, "cashDiff": 50}') $$, 'managers choose the limits');
select throws_ok($$ select public.set_branch_watch('64000000-0000-0000-0000-0000000000b1', '{"enabled": true, "voidCount": 0}') $$, 'P0001', null, 'sensible ones');
select pg_temp.login('03');
select throws_ok($$ select public.set_branch_watch('64000000-0000-0000-0000-0000000000b1', '{"enabled": false}') $$, 'PT403', null, 'cashiers do not');
select throws_ok($$ select public.branch_watch('64000000-0000-0000-0000-0000000000b1') $$, 'PT404', null, 'nor see who was noted');

reset role;
create function pg_temp.void_one(p text) returns void language sql security definer as $$
  update public.order_items set status = 'voided', void_reason = 'x'
   where id = (select i.id from public.order_items i join public.bill_lines l on l.order_item_id = i.id
                where l.bill_id = (select v from ids where k = p) and i.status = 'sent' limit 1) $$;
create function pg_temp.told(p_kind text) returns text[] language sql security definer as $$
  select array_agg(right(user_id::text, 2) order by user_id) from public.notifications where tenant_id = '64000000-0000-0000-0000-00000000000a' and kind = 'staff_alert' and title like p_kind || '%' $$;
select pg_temp.login('02');
select pg_temp.void_one('e');
select is(pg_temp.told('ยกเลิก'), null, 'one cancelled dish is nothing');
select pg_temp.void_one('e');
select is(pg_temp.told('ยกเลิก'), array['01'], 'the second: the owner hears, not the manager who did it');
select pg_temp.void_one('e');
select is(pg_temp.told('ยกเลิก'), array['01'], 'once, while nobody has looked');
select is((select (times, amount)::text from public.staff_alerts where kind = 'voids' and branch_id = '64000000-0000-0000-0000-0000000000b1'), (3, 321.00)::text, 'the numbers keep up');
select is((public.branch_watch('64000000-0000-0000-0000-0000000000b1') -> 'alerts' -> 0 -> 'mine'), 'true'::jsonb, 'marked as about the reader');
select throws_ok($$ select public.check_staff_alert(id) from public.staff_alerts where kind = 'voids' $$, 'PT403', null, 'who cannot clear it');
select pg_temp.login('01');
select lives_ok($$ select public.check_staff_alert(id) from public.staff_alerts where kind = 'voids' $$, 'the owner can');
select pg_temp.login('02');
select pg_temp.void_one('e');
select is(pg_temp.told('ยกเลิก'), array['01', '01'], 'grew after being checked: told again');

select lives_ok(format('select public.set_bill_discount(%L, 60, %L)', pg_temp.id('d'), 'เพื่อน'), 'with the 16.05 from before');
select is(pg_temp.told('ให้ส่วนลด'), null, 'under the limit');
select lives_ok(format('select public.set_bill_discount(%L, 90, %L)', pg_temp.id('d'), 'เพื่อน'), 'a bigger one');
select is(pg_temp.told('ให้ส่วนลด'), array['01'], 'over it, counting each bill once');
select pg_temp.login('03');
select lives_ok(format('select public.split_bill_evenly(%L, 2)', pg_temp.id('d')), 'the cashier splits that bill');
reset role;
select is((select array_agg(distinct right(discount_by::text, 2)) from public.bills where discount_reason = 'เพื่อน'), array['02'], 'the discount stays with who gave it');

select pg_temp.login('02');
select public.open_cash_drawer('64000000-0000-0000-0000-0000000000b1', 500);
select public.close_cash_drawer('64000000-0000-0000-0000-0000000000b1', 440);
select is(pg_temp.told('เงินในลิ้นชัก'), array['01'], 'a short drawer');
select is((select count(*)::int from public.staff_alerts), 3, 'managers read them');

select * from finish();
rollback;
