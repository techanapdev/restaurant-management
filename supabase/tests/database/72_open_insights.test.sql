-- pgTAP: summaries read with an API key.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('72000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;
insert into auth.users (id, email, aud, role) values (pg_temp.k('01'), 'owner72@test.local', 'authenticated', 'authenticated'), (pg_temp.k('02'), 'other72@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 72', 'shop-72', 'growth', pg_temp.k('01'), 'active'), (pg_temp.k('a2'), 'ร้านอื่น 72', 'shop-72b', 'growth', pg_temp.k('02'), 'active');
insert into public.branches (id, tenant_id, name, code) values
  (pg_temp.k('b1'), pg_temp.k('a1'), 'หนึ่ง', 'ONE'), (pg_temp.k('b2'), pg_temp.k('a1'), 'สอง', 'TWO'), (pg_temp.k('b9'), pg_temp.k('a2'), 'อื่น', 'ONE');
insert into public.api_keys (tenant_id, branch_id, name, token_hash, tail) values
  (pg_temp.k('a1'), null, 'all', pg_temp.h('all'), 'aaaa'), (pg_temp.k('a1'), pg_temp.k('b1'), 'one', pg_temp.h('one'), 'bbbb');
insert into public.menu_items (id, tenant_id, name, price) values (pg_temp.k('d1'), pg_temp.k('a1'), 'กะเพราไก่', 60), (pg_temp.k('d2'), pg_temp.k('a1'), 'ชาเย็น', 30);
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at) select gen_random_uuid(), x.t, x.b, x.s::public.bill_status, x.total, x.at::timestamptz from (values
  (pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 100, '2026-12-10 23:59+07'), (pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 50, '2026-12-11 00:00+07'),
  (pg_temp.k('a1'), pg_temp.k('b2'), 'paid', 200, '2026-12-10 12:00+07'), (pg_temp.k('a1'), pg_temp.k('b1'), 'voided', 999, '2026-12-10 12:00+07'),
  (pg_temp.k('a2'), pg_temp.k('b9'), 'paid', 777, '2026-12-10 12:00+07')) x(t, b, s, total, at);
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at, created_at)
  select ('72000000-0000-0000-0001-00000000000' || n)::uuid, pg_temp.k('a1'), pg_temp.k('b1'), 'dine_in', '2026-12-10 12:00+07', '2026-12-10 12:00+07' from generate_series(1, 3) n;
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, status, modifiers, created_at)
  select gen_random_uuid(), pg_temp.k('a1'), pg_temp.k('b1'), o.id, x.id, x.name, 2, x.price, 'served', '[{"name": "เผ็ดน้อย"}]', '2026-12-10 12:00+07'
    from public.orders o, (values (pg_temp.k('d1'), 'กะเพราไก่ · เผ็ดน้อย', 60), (pg_temp.k('d2'), 'ชาเย็น', 30)) x(id, name, price) where o.tenant_id = pg_temp.k('a1');
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, status, created_at)
  select gen_random_uuid(), pg_temp.k('a1'), pg_temp.k('b1'), '72000000-0000-0000-0001-000000000001', pg_temp.k('d1'), 'x', 50, 60, 'voided', '2026-12-10 12:00+07';

create function pg_temp.sales(h text, b uuid default null) returns jsonb language sql as $$ select public.api_sales(pg_temp.h(h), b, '2026-12-10', '2026-12-10') $$;
create function pg_temp.dishes(h text, b uuid default null) returns jsonb language sql as $$ select public.api_dishes(pg_temp.h(h), b, '2026-12-10', '2026-12-10') $$;
select is((select sum((x ->> 'sales')::numeric) from jsonb_array_elements(pg_temp.sales('all') -> 'days') x), 300::numeric, 'the day''s paid bills of both branches, by the shop''s clock');
select is((select sum((x ->> 'sales')::numeric) from jsonb_array_elements(pg_temp.sales('one') -> 'days') x), 100::numeric, 'a branch key adds up its branch');
select is(jsonb_array_length(pg_temp.sales('all') -> 'hours'), 2, 'by hour');
select throws_ok($$ select pg_temp.sales('one', pg_temp.k('b2')) $$, 'PT403', null, 'not another branch');
select throws_ok($$ select pg_temp.sales('all', pg_temp.k('b9')) $$, 'PT404', null, 'not another shop''s');
select throws_ok($$ select pg_temp.dishes('nope') $$, 'PT401', null, 'an unknown key');
select throws_ok(format('select public.api_dishes(%L, null, %L, %L)', pg_temp.h('all'), '2026-01-01', '2026-12-10'), 'P0001', null, 'at most 92 days');
select is((pg_temp.dishes('all') ->> 'orders')::int, 3, 'orders');
select is((select sum((x ->> 'qty')::int)::int from jsonb_array_elements(pg_temp.dishes('all') -> 'rows') x where x ->> 'name' = 'กะเพราไก่'), 6, 'cancelled dishes are left out');
select is(pg_temp.dishes('all') -> 'rows' -> 0 -> 'options', '["เผ็ดน้อย"]'::jsonb, 'with the options chosen');
select is((pg_temp.dishes('all') -> 'pairs' -> 0 ->> 'orders')::int, 3, 'what goes together');
select is(pg_temp.dishes('all') -> 'ingredients', 'null'::jsonb, 'ingredients need the stock add-on');
set local role authenticated;
select throws_ok($$ select public.api_sales('x', null, '2026-12-10', '2026-12-10') $$, '42501', null, 'signed-in people can''t call it');
reset role;
select * from finish();
rollback;
