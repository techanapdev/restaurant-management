-- pgTAP: past days behind the forecast and prep list.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('70000000-0000-0000-0000-0000000000' || n)::uuid $$;

insert into auth.users (id, email, aud, role) values
  (pg_temp.k('01'), 'owner70@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('02'), 'cashier70@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('03'), 'other70@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 70', 'shop-70', 'growth', pg_temp.k('01'), 'active'),
  (pg_temp.k('a2'), 'ร้านอื่น 70', 'shop-70b', 'growth', pg_temp.k('03'), 'active');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หลัก', 'MAIN');
insert into public.role_assignments (tenant_id, branch_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('02'), 'cashier', 'permanent');
insert into public.menu_items (id, tenant_id, name, price, active) values
  (pg_temp.k('d1'), pg_temp.k('a1'), 'กะเพรา', 60, true), (pg_temp.k('d2'), pg_temp.k('a1'), 'เลิกขาย', 60, false);
insert into public.ingredients (id, tenant_id, name, unit) values (pg_temp.k('e1'), pg_temp.k('a1'), 'หมู', 'กรัม');
insert into public.recipe_lines (tenant_id, menu_item_id, ingredient_id, qty) values (pg_temp.k('a1'), pg_temp.k('d1'), pg_temp.k('e1'), 120);
-- 23:30 on the 10th and 00:30 on the 11th in Bangkok; the 12th is not over yet.
insert into public.bills (id, tenant_id, branch_id, status, total, vat, closed_at) values
  (pg_temp.k('c1'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 107, 7, '2026-12-10 23:30+07'),
  (pg_temp.k('c2'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 50, 0, '2026-12-11 00:30+07'),
  (pg_temp.k('c3'), pg_temp.k('a1'), pg_temp.k('b1'), 'voided', 900, 0, '2026-12-11 12:00+07'),
  (pg_temp.k('c4'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 900, 0, '2026-12-12 12:00+07');
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at) values (pg_temp.k('f1'), pg_temp.k('a1'), pg_temp.k('b1'), 'takeaway', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, status, buffet_included, created_at) values
  (pg_temp.k('11'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('f1'), pg_temp.k('d1'), 'กะเพรา', 2, 60, 'served', false, '2026-12-10 23:30+07'),
  (pg_temp.k('12'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('f1'), pg_temp.k('d1'), 'กะเพรา', 3, 0, 'served', true, '2026-12-10 12:00+07'),
  (pg_temp.k('13'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('f1'), pg_temp.k('d1'), 'กะเพรา', 9, 60, 'voided', false, '2026-12-10 12:00+07'),
  (pg_temp.k('14'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('f1'), pg_temp.k('d2'), 'เลิกขาย', 1, 60, 'served', false, '2026-12-10 12:00+07');

select pg_temp.login(pg_temp.k('01'));
create temp table h as select public.sales_history(pg_temp.k('b1'), '2026-12-12') as r;
select is((select jsonb_array_length(r -> 'days') from h), 2, 'two days with paid bills, the unfinished day left out');
select is((select r -> 'days' -> 0 from h), '{"day": "2026-12-10", "sales": 100.00, "bills": 1}'::jsonb, 'before VAT, by the shop''s own day');
select is((select (r -> 'days' -> 1 ->> 'sales')::numeric from h), 50::numeric, 'after midnight is the next day; cancelled bills don''t count');
select is((select r -> 'dishes' -> 0 -> 'days' from h), '{"2026-12-10": 5}'::jsonb, 'buffet dishes are cooked too, cancelled ones are not');
select is((select jsonb_array_length(r -> 'dishes') from h), 1, 'a dish off the menu is left out');
select is((select r -> 'ingredients' from h), 'null'::jsonb, 'no ingredients without the stock add-on');
select throws_ok(format('select public.sales_history(%L, %L, 365)', pg_temp.k('b1'), '2026-12-12'), 'P0001', null, 'at most 92 days');
reset role;

update public.tenant_terms set deal_features = '{"stock": true}' where tenant_id = pg_temp.k('a1');
select ok(app.has_feature(pg_temp.k('a1'), 'stock'), 'the add-on is on');
select pg_temp.login(pg_temp.k('01'));
select is((select r -> 'ingredients' -> 0 -> 'perDish' from (select public.sales_history(pg_temp.k('b1'), '2026-12-12') as r) x),
  jsonb_build_object(pg_temp.k('d1'), 120.000), 'with it, what each dish uses');
select is((select r -> 'ingredients' -> 0 -> 'onHand' from (select public.sales_history(pg_temp.k('b1'), '2026-12-12') as r) x), 'null'::jsonb, 'not counted yet: unknown, not zero');
reset role;
select pg_temp.login(pg_temp.k('02'));
select throws_ok(format('select public.sales_history(%L, %L)', pg_temp.k('b1'), '2026-12-12'), 'PT404', null, 'a cashier doesn''t see sales');
reset role;
select pg_temp.login(pg_temp.k('03'));
select throws_ok(format('select public.sales_history(%L, %L)', pg_temp.k('b1'), '2026-12-12'), 'PT404', null, 'nor another shop');
reset role;
select * from finish();
rollback;
