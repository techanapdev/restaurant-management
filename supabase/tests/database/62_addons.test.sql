-- pgTAP: add-ons: stock and recipes, delivery apps keyed in by hand, the accountant's month.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '62000000-0000-0000-0000-00000000000' || p, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
insert into auth.users (id, email) select ('62000000-0000-0000-0000-00000000000' || n)::uuid, 'u' || n || '@a62.test' from generate_series(1, 6) n;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('62000000-0000-0000-0000-0000000000a1', 'ร้านเสริม', 'a62', 'growth', '62000000-0000-0000-0000-000000000001', 'active'),
  ('62000000-0000-0000-0000-0000000000a2', 'ร้านอื่น', 'a62-2', 'growth', '62000000-0000-0000-0000-000000000006', 'active');
insert into public.branches (id, tenant_id, name, code) values
  ('62000000-0000-0000-0000-0000000000b1', '62000000-0000-0000-0000-0000000000a1', 'B1', 'B1'),
  ('62000000-0000-0000-0000-0000000000b2', '62000000-0000-0000-0000-0000000000a1', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('62000000-0000-0000-0000-0000000000a1', '62000000-0000-0000-0000-000000000002', 'cashier', '62000000-0000-0000-0000-0000000000b1'),
  ('62000000-0000-0000-0000-0000000000a1', '62000000-0000-0000-0000-000000000003', 'kitchen', '62000000-0000-0000-0000-0000000000b1'),
  ('62000000-0000-0000-0000-0000000000a1', '62000000-0000-0000-0000-000000000004', 'branch_manager', '62000000-0000-0000-0000-0000000000b1'),
  ('62000000-0000-0000-0000-0000000000a1', '62000000-0000-0000-0000-000000000005', 'branch_manager', '62000000-0000-0000-0000-0000000000b2');
insert into public.menu_items (id, tenant_id, name, price, delivery_price) values
  ('62000000-0000-0000-0000-0000000000e1', '62000000-0000-0000-0000-0000000000a1', 'ข้าวผัด', 50, 70),
  ('62000000-0000-0000-0000-0000000000e2', '62000000-0000-0000-0000-0000000000a1', 'ไข่ดาว', 10, null),
  ('62000000-0000-0000-0000-0000000000e3', '62000000-0000-0000-0000-0000000000a1', 'น้ำเปล่า', 15, null);
\set shop '''62000000-0000-0000-0000-0000000000a1'''
\set b1 '''62000000-0000-0000-0000-0000000000b1'''
\set b2 '''62000000-0000-0000-0000-0000000000b2'''
\set rice '''62000000-0000-0000-0000-0000000000e1'''
\set egg '''62000000-0000-0000-0000-0000000000e2'''
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from ids where k = p $$;
create function pg_temp.sell(p_n int, p_item uuid, p_qty int, p_extra jsonb default '{}') returns void language sql as $$
  select public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', ('62000000-0000-0000-0001-' || lpad(p_n::text, 12, '0'))::uuid, 'tenant_id', '62000000-0000-0000-0000-0000000000a1',
       'branch_id', '62000000-0000-0000-0000-0000000000b1', 'channel', 'takeaway', 'client_created_at', now()) || p_extra,
    'items', jsonb_build_array(jsonb_build_object('id', ('62000000-0000-0000-0002-' || lpad(p_n::text, 12, '0'))::uuid, 'menu_item_id', p_item, 'name', 'x', 'qty', p_qty, 'unit_price', 1))))) $$;
create function pg_temp.hand(p text) returns numeric language sql security definer as $$
  select on_hand from public.branch_stock where branch_id = '62000000-0000-0000-0000-0000000000b1' and ingredient_id = pg_temp.id(p) $$;
create function pg_temp.off(p uuid) returns boolean language sql security definer as $$
  select sold_out from public.branch_menu where branch_id = '62000000-0000-0000-0000-0000000000b1' and menu_item_id = p $$;
create function pg_temp.today() returns date language sql security definer as $$ select app.branch_today('62000000-0000-0000-0000-0000000000b1') $$;
create function pg_temp.cash() returns numeric language sql security definer as $$ select (app.day_totals('62000000-0000-0000-0000-0000000000b1', pg_temp.today()) #>> '{byMethod,cash}')::numeric $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Sold separately
select ok(not app.has_feature(:shop, 'stock') and not app.has_feature(:shop, 'delivery_apps') and not app.has_feature(:shop, 'accounting'), 'a shop starts without the add-ons');
select ok(app.has_feature(:shop, 'promotions'), 'and keeps the rest');
select pg_temp.login('1');
select throws_ok(format('select public.save_ingredient(%L, null, %L, %L)', :shop, 'ไข่', 'ฟอง'), 'PT403', null, 'no ingredients without stock');
select throws_ok(format('select public.stock_overview(%L)', :b1), 'PT403', null, 'no stock page');
select throws_ok(format('select public.set_delivery_apps(%L, %L)', :b1, '{"grab": 30}'), 'PT403', null, 'no delivery apps');
select throws_ok(format('select public.accounting_month(%L, current_date)', :b1), 'PT403', null, 'no sales file');
select lives_ok(format('select pg_temp.sell(1, %L, 1, %L)', :rice, '{"channel": "delivery", "delivery_app": "grab", "delivery_ref": "GF-1"}'), 'selling is not affected');
select is((select delivery_app from public.orders where id = '62000000-0000-0000-0001-000000000001'), null, 'the app is not kept');
reset role;
update public.tenant_terms set deal_features = '{"stock": true, "delivery_apps": true, "accounting": true}' where tenant_id = :shop;

-- Ingredients and recipes
select pg_temp.login('4');
select throws_ok(format('select public.save_ingredient(%L, null, %L, %L)', :shop, 'ไข่', 'ฟอง'), 'PT403', null, 'a branch manager cannot change the brand''s ingredients');
select pg_temp.login('6');
select throws_ok(format('select public.save_ingredient(%L, null, %L, %L)', :shop, 'ไข่', 'ฟอง'), 'PT403', null, 'nor another shop');
select throws_ok(format('select public.stock_overview(%L)', :b1), 'PT404', null, 'which sees no stock');
select is((select count(*) from public.ingredients), 0::bigint, 'nor ingredients');
select pg_temp.login('1');
insert into ids select 'egg', public.save_ingredient(:shop, null, ' ไข่ ', 'ฟอง');
insert into ids select 'grain', public.save_ingredient(:shop, null, 'ข้าวสาร', 'กรัม');
insert into ids select 'oil', public.save_ingredient(:shop, null, 'น้ำมัน', 'มล.');
select throws_ok(format('select public.save_ingredient(%L, null, %L, %L)', :shop, 'ไข่', 'แผง'), 'P0001', null, 'one name once');
select lives_ok(format('select public.save_recipe(%L, %L)', :rice, jsonb_build_array(
  jsonb_build_object('ingredientId', pg_temp.id('egg'), 'qty', 1), jsonb_build_object('ingredientId', pg_temp.id('grain'), 'qty', 150.5),
  jsonb_build_object('ingredientId', pg_temp.id('oil'), 'qty', 10))), 'a recipe');
select lives_ok(format('select public.save_recipe(%L, %L)', :egg, jsonb_build_array(jsonb_build_object('ingredientId', pg_temp.id('egg'), 'qty', 2))), 'another');
select throws_ok(format('select public.save_recipe(%L, %L)', :egg, jsonb_build_array(jsonb_build_object('ingredientId', gen_random_uuid(), 'qty', 2))), 'P0001', null, 'not with an unknown ingredient');
select throws_ok(format('select public.save_recipe(%L, %L)', :egg, jsonb_build_array(jsonb_build_object('ingredientId', pg_temp.id('egg'), 'qty', 0))), 'P0001', null, 'nor nothing of it');
select throws_ok(format('select public.save_ingredient(%L, %L, %L, %L)', :shop, pg_temp.id('egg'), 'ไข่', 'แผง'), 'P0001', null, 'the unit is fixed once used');
select is(jsonb_array_length(public.ingredient_book(:shop) -> 'ingredients'), 3, 'the book lists them');
select throws_ok('insert into public.branch_stock values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid())', '42501', null, 'no direct writes');

-- Not tracked until counted
select pg_temp.sell(2, :rice, 1);
select is((select count(*) from public.stock_moves), 0::bigint, 'a sale before the first count moves nothing');

-- Count, receive, waste
select pg_temp.login('3');
select throws_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 5)', :b1, pg_temp.id('egg'), 'count'), 'PT403', null, 'the kitchen looks but does not count');
select is((public.stock_overview(:b1) ->> 'canEdit')::boolean, false, 'and is told so');
select pg_temp.login('2');
select throws_ok(format('select public.stock_overview(%L)', :b1), 'PT404', null, 'a cashier has no stock page');
select pg_temp.login('5');
select throws_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 5)', :b1, pg_temp.id('egg'), 'count'), 'PT404', null, 'nor another branch''s manager');
select pg_temp.login('4');
select throws_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 5)', :b1, pg_temp.id('egg'), 'waste'), 'P0001', null, 'no waste before a count');
select is(public.record_stock('62000000-0000-0000-0003-000000000001', :b1, pg_temp.id('egg'), 'count', 4), 4::numeric, 'counted');
select is(public.record_stock('62000000-0000-0000-0003-000000000002', :b1, pg_temp.id('egg'), 'receive', 6, 27), 10::numeric, 'received');
select is(public.record_stock('62000000-0000-0000-0003-000000000002', :b1, pg_temp.id('egg'), 'receive', 6, 27), 10::numeric, 'sent twice, counted once');
select is((select unit_cost from public.ingredients where id = pg_temp.id('egg')), 4.5, 'what one costs');
select is(public.record_stock(gen_random_uuid(), :b1, pg_temp.id('egg'), 'waste', 2, null, 'แตก'), 8::numeric, 'wasted');
select throws_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, -1)', :b1, pg_temp.id('egg'), 'count'), 'P0001', null, 'not less than nothing');
select throws_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 0)', :b1, pg_temp.id('egg'), 'receive'), 'P0001', null, 'a delivery of nothing');
select lives_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 10000)', :b1, pg_temp.id('grain'), 'count'), 'rice counted');
select lives_ok(format('select public.set_stock_alert(%L, %L, 5)', :b1, pg_temp.id('egg')), 'warn at 5');
select throws_ok(format('select public.set_stock_alert(%L, %L, 5)', :b1, pg_temp.id('oil')), 'P0001', null, 'not for what is not counted');

-- Sales
select pg_temp.login('2');
select pg_temp.sell(3, :rice, 2);
select is(pg_temp.hand('egg') || ' ' || pg_temp.hand('grain'), '6.000 9699.000', 'a sale uses its recipe');
select pg_temp.sell(3, :rice, 2);
select is(pg_temp.hand('egg'), 6.000, 'the same order again uses nothing');
reset role;
select is((select count(*) from public.notifications where kind = 'stock_low' and tenant_id = :shop), 0::bigint, 'no warning yet');
select pg_temp.login('2');
select pg_temp.sell(4, :egg, 1);
reset role;
select is((select array_agg(right(user_id::text, 1) order by user_id) from public.notifications where kind = 'stock_low' and tenant_id = :shop), '{1,4}', 'below 5: the owner and this branch''s manager hear');
select pg_temp.login('4');
update public.order_items set status = 'voided', void_reason = 'x' where id = '62000000-0000-0000-0002-000000000004';
select is(pg_temp.hand('egg'), 6.000, 'cancelled before cooking: given back');
select pg_temp.login('2');
select pg_temp.sell(5, :egg, 1);
reset role;
update public.order_items set status = 'preparing' where id = '62000000-0000-0000-0002-000000000005';
update public.order_items set status = 'voided', void_reason = 'x' where id = '62000000-0000-0000-0002-000000000005';
select is(pg_temp.hand('egg'), 4.000, 'cancelled while cooking: used');

-- Off and back on sale
select pg_temp.login('2');
select pg_temp.sell(6, :rice, 3);
select ok(pg_temp.off(:egg) and not pg_temp.off(:rice), '1 egg left: the dish that needs 2 goes off sale, the one that needs 1 stays');
select throws_ok(format('select pg_temp.sell(7, %L, 1)', :egg), 'P0001', null, 'and cannot be ordered');
select public.set_item_sold_out(:b1, :egg, 'available');
select pg_temp.sell(8, :rice, 1);
select ok(not pg_temp.off(:egg), 'staff put it back: the next sale does not overrule them');
select ok(pg_temp.off(:rice), 'no eggs: rice is off too');
select pg_temp.sell(9, :egg, 1);
select is(pg_temp.hand('egg'), -2.000, 'a wrong count never stops a sale');
select public.set_item_sold_out(:b1, :egg, 'until_back');
select pg_temp.login('4');
select lives_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 30)', :b1, pg_temp.id('egg'), 'receive'), 'a delivery');
select ok(not pg_temp.off(:rice), 'brings back what the stock took off');
select ok(pg_temp.off(:egg), 'but not what a person did');
select lives_ok(format('select public.set_stock_sold_out(%L, false)', :b1), 'turned off');
select lives_ok(format('select public.record_stock(gen_random_uuid(), %L, %L, %L, 0)', :b1, pg_temp.id('egg'), 'count'), 'nothing left');
select ok(not pg_temp.off(:rice), 'the menu is left alone');
select ok((select bool_and(on_hand is not null) from public.stock_moves) and
  (select on_hand from public.stock_moves where ingredient_id = pg_temp.id('egg') order by at desc limit 1) = 0, 'every move keeps the balance');
select ok(jsonb_array_length(public.stock_history(:b1, pg_temp.id('egg'))) >= 10, 'the history');
select is((select sum(change) from public.stock_moves where ingredient_id = pg_temp.id('egg')), pg_temp.hand('egg'), 'moves add up to what is there');

-- Delivery apps
select throws_ok(format('select public.set_delivery_apps(%L, %L)', :b1, '{"ubereats": 30}'), 'P0001', null, 'known apps only');
select throws_ok(format('select public.set_delivery_apps(%L, %L)', :b1, '{"grab": 130}'), 'P0001', null, 'a rate up to 100');
select lives_ok(format('select public.set_delivery_apps(%L, %L)', :b1, '{"grab": 30, "lineman": 0}'), 'rates');
select is((select settings ->> 'stockSoldOut' from public.branches where id = :b1), 'false', 'other settings stay');
select pg_temp.login('2');
select throws_ok(format('select public.set_delivery_apps(%L, %L)', :b1, '{}'), 'PT403', null, 'not a cashier');
select pg_temp.sell(20, :rice, 2, '{"channel": "delivery", "delivery_app": "grab", "delivery_ref": " GF-123 "}');
select is((select label from public.table_sessions where id = '62000000-0000-0000-0001-000000000020'), 'GrabFood GF-123', 'known by the app''s number');
select is((select unit_price from public.order_items where id = '62000000-0000-0000-0002-000000000020'), 70.00, 'at the delivery price');
select pg_temp.sell(21, :rice, 1, '{"channel": "delivery", "delivery_app": "lineman"}');
select matches((select label from public.table_sessions where id = '62000000-0000-0000-0001-000000000021'), '^LINE MAN #[0-9A-F]{4}$', 'or by ours');
select pg_temp.sell(22, :rice, 1, '{"channel": "takeaway", "delivery_app": "grab"}');
select is((select delivery_app from public.orders where id = '62000000-0000-0000-0001-000000000022'), null, 'only for delivery');
select is(public.party_delivery_app('62000000-0000-0000-0001-000000000020'), 'grab', 'the checkout is told');
insert into ids select 'bill', public.prepare_session_bill('62000000-0000-0000-0001-000000000020');
insert into ids select 'till', public.prepare_session_bill('62000000-0000-0000-0001-000000000022');
select throws_ok(format('select public.record_payment(gen_random_uuid(), %L, %L, 50)', pg_temp.id('till'), 'other'), 'P0001', null, 'the app pays only for its own orders');
reset role;
update public.branches set settings = settings || '{"paymentMethods": ["cash"]}' where id = :b1;
select pg_temp.login('4');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('bill'), 'other', 140, 'GrabFood GF-123') ->> 'billStatus', 'paid', 'paid by the app');
select is(public.record_payment(gen_random_uuid(), pg_temp.id('till'), 'cash', 50) ->> 'billStatus', 'paid', 'the till as before');
select is(public.delivery_report(:b1, pg_temp.today(), pg_temp.today()),
  '[{"app": "grab", "orders": 1, "sales": 140.00, "rate": 30, "fee": 42.00, "net": 98.00}]'::jsonb, 'what the app should pay');
select is(pg_temp.cash(), 50.00, 'it is not in the cash drawer');

-- The accountant's month
select is((select count(*) from jsonb_array_elements(public.accounting_month(:b1, pg_temp.today()))), 2::bigint, 'every paid bill');
select is((select sum((r ->> 'total')::numeric) from jsonb_array_elements(public.accounting_month(:b1, pg_temp.today())) r), 190.00, 'adds up');
select is((select r -> 'paid' from jsonb_array_elements(public.accounting_month(:b1, pg_temp.today())) r where (r ->> 'total')::numeric = 140), '{"other": 140.00}'::jsonb, 'with how it was paid');
select is(public.accounting_month(:b1, (pg_temp.today() - interval '2 months')::date), '[]'::jsonb, 'another month is empty');
select pg_temp.login('2');
select throws_ok(format('select public.accounting_month(%L, current_date)', :b1), 'PT404', null, 'not a cashier');
select pg_temp.login('5');
select throws_ok(format('select public.delivery_report(%L, current_date, current_date)', :b1), 'PT404', null, 'nor another branch');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(format('select public.stock_overview(%L)', :b1), '42501', null, 'nobody signed out');
reset role;
select * from finish();
rollback;
