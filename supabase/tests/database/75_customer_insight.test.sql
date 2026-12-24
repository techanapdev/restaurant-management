-- pgTAP: who comes back, how groups behave, what a plate costs, and the closed door to other shops.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('75000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.g(s text) returns uuid language sql immutable as $$ select md5('75' || s)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;

insert into auth.users (id, email, aud, role) values (pg_temp.k('01'), 'owner75@test.local', 'authenticated', 'authenticated'), (pg_temp.k('02'), 'brand75@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values (pg_temp.k('a1'), 'ร้าน 75', 'shop-75', 'growth', pg_temp.k('01'), 'active');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) select pg_temp.g('t' || i), 'ตลาด ' || i, 'market-75-' || i, 'growth', pg_temp.k('02'), 'active' from generate_series(1, 9) i;
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หนึ่ง', 'ONE'), (pg_temp.k('b2'), pg_temp.k('a1'), 'สอง', 'TWO');
insert into public.branches (id, tenant_id, name, code) select pg_temp.g('b' || i), pg_temp.g('t' || i), 'หลัก', 'MAIN' from generate_series(1, 9) i;
insert into public.role_assignments (tenant_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('02'), 'brand_manager', 'permanent');
insert into public.menu_items (id, tenant_id, name, price) values (pg_temp.k('d1'), pg_temp.k('a1'), 'กะเพรา', 60), (pg_temp.k('d2'), pg_temp.k('a1'), 'ข้าวผัด', 50);
insert into public.menu_items (id, tenant_id, name, price) select pg_temp.g('d' || i), pg_temp.g('t' || i), ' กะเพรา', 50 + i from generate_series(1, 9) i;
insert into public.api_keys (tenant_id, branch_id, name, token_hash, tail) values (pg_temp.k('a1'), null, 'key', pg_temp.h('all'), 'aaaa'), (pg_temp.k('a1'), pg_temp.k('b1'), 'one', pg_temp.h('one'), 'bbbb');

-- Ten members first came 60 days ago: six for กะเพรา, of whom five came back a week later; four for ข้าวผัด.
insert into public.customers (id, tenant_id, display_name) select pg_temp.g('c' || i), pg_temp.k('a1'), 'ลับ ' || i from generate_series(1, 10) i;
create function pg_temp.visit(c int, days int, dish text) returns void language plpgsql as $$
declare s uuid := gen_random_uuid(); o uuid := gen_random_uuid(); i uuid := gen_random_uuid(); b uuid := gen_random_uuid(); t timestamptz := now() - make_interval(days => days);
begin
  insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, opened_at, closed_at) values (s, pg_temp.k('a1'), pg_temp.k('b1'), 'T' || c, 2, t - interval '40 minutes', t);
  insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values (o, pg_temp.k('a1'), pg_temp.k('b1'), s, 'dine_in', t);
  insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, created_at) values (i, pg_temp.k('a1'), pg_temp.k('b1'), o, pg_temp.k(dish), 'x', 1, 100, t);
  insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, total, customer_id, opened_at, closed_at) values (b, pg_temp.k('a1'), pg_temp.k('b1'), s, 'paid', 100, 100, pg_temp.g('c' || c), t, t);
  insert into public.bill_lines (tenant_id, bill_id, order_item_id, description, qty, unit_price, amount) values (pg_temp.k('a1'), b, i, 'x', 1, 100, 100);
end $$;
select pg_temp.visit(i, 60, case when i <= 6 then 'd1' else 'd2' end) from generate_series(1, 10) i;
select pg_temp.visit(i, 53, 'd2') from generate_series(1, 5) i;

create temp table r on commit drop as select public.api_returning(pg_temp.h('all'), null) as j;
select is((select (j ->> 'members')::int from r), 10, 'members are counted');
select is((select (j ->> 'came_back_percent')::numeric from r), 50.0, 'half came back within 30 days');
select is((select j -> 'first_dishes' from r), '[{"dish":"กะเพรา","members":6,"came_back_percent":83.3}]', 'by first dish, and four members are too few to show');
select is((select j -> 'by_visits' -> 0 ->> 'members' from r) || '/' || (select j -> 'by_visits' -> 1 ->> 'members' from r), '5/5', 'grouped by visits');
select is((select (j ->> 'usual_gap_days')::numeric from r), 7::numeric, 'the usual gap');
select unalike((select j::text from r), '%ลับ%', 'no names');
update public.bills set customer_id = null where customer_id = pg_temp.g('c1');
select is(public.api_returning(pg_temp.h('all'), null) -> 'by_visits' -> 1 -> 'members', 'null', 'a group of four is hidden');
select throws_ok($$ select public.api_returning(pg_temp.h('one'), pg_temp.k('b2')) $$, 'PT403', null, 'a key of one branch stays there');
select throws_ok($$ select public.api_returning('nope', null) $$, 'PT401', null, 'a key is needed');

select is(public.api_visits(pg_temp.h('all'), null, current_date - 70, current_date) -> 'by_size', '[{"guests":"2","tables":15,"average_bill":100.00,"per_guest":50.00,"usual_minutes":40}]', 'tables by size of the group');
select throws_ok($$ select public.api_visits(pg_temp.h('all'), null, current_date - 100, current_date) $$, 'P0001', null, 'not more than 92 days');

-- Other shops: closed until there are terms, then only for those who give too, and only with ten shops.
select is(public.api_market(pg_temp.h('all')), '{"open": false}', 'closed: there are no terms');
select pg_temp.login(pg_temp.k('01'));
select throws_ok($$ select public.set_market_sharing(pg_temp.k('a1'), 'v1') $$, 'P0001', null, 'so nobody can agree');
reset role;
insert into public.market_terms (version, body) values ('v1', 'ทดสอบ');
select is(public.api_market(pg_temp.h('all')), '{"open": true, "joined": false}', 'who does not give does not get');
select pg_temp.login(pg_temp.k('02'));
select throws_ok($$ select public.set_market_sharing(pg_temp.k('a1'), 'v1') $$, 'PT403', null, 'the owner agrees, nobody else');
reset role;
select pg_temp.login(pg_temp.k('01'));
select lives_ok($$ select public.set_market_sharing(pg_temp.k('a1'), 'v1') $$, 'the owner agrees');
reset role;
insert into public.market_sharing (tenant_id, terms_version) select pg_temp.g('t' || i), 'v1' from generate_series(1, 8) i;
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at) select pg_temp.g('o' || i), pg_temp.g('t' || i), pg_temp.g('b' || i), 'dine_in', now() from generate_series(1, 9) i;
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, created_at) select gen_random_uuid(), pg_temp.g('t' || i), pg_temp.g('b' || i), pg_temp.g('o' || i), pg_temp.g('d' || i), 'x', 99 + i, 50, now() - interval '3 days' from generate_series(1, 9) i;
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at) values (pg_temp.g('own'), pg_temp.k('a1'), pg_temp.k('b1'), 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, created_at) values (gen_random_uuid(), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.g('own'), pg_temp.k('d1'), 'x', 200, 60, now() - interval '3 days');
select is(public.api_market(pg_temp.h('all')) -> 'dishes', '[]', 'nine shops are too few');
insert into public.market_sharing (tenant_id, terms_version) values (pg_temp.g('t9'), 'v1');
select is(public.api_market(pg_temp.h('all')) -> 'dishes', '[{"dish":"กะเพรา","shops_at_least":10,"price_low":55,"price_usual":55,"price_high":60,"usual_percent_of_dishes":100.0}]', 'ten are enough, prices rounded');
select pg_temp.login(pg_temp.k('01'));
select public.set_market_sharing(pg_temp.k('a1'), null);
select throws_ok($$ select * from public.market_sharing $$, '42501', null, 'nobody reads who takes part');
reset role;
select is(public.api_market(pg_temp.h('all')) ->> 'joined', 'false', 'out again, at once');
select * from finish();
rollback;
