-- pgTAP: AI apps propose changes, small ones apply, big ones wait for the owner, all can be undone.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);
create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('74000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;
create function pg_temp.propose(app text, kind text, items jsonb) returns uuid language sql as $$ select (public.propose_ai_change(pg_temp.h(app), kind, jsonb_build_object('items', items)) ->> 'id')::uuid $$;
create function pg_temp.price(n text, p numeric) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('id', pg_temp.k(n), 'price', p)) $$;
create function pg_temp.last() returns uuid language sql as $$ select id from public.ai_changes order by created_at desc, ctid desc limit 1 $$;

insert into auth.users (id, email, aud, role) values
  (pg_temp.k('01'), 'owner74@test.local', 'authenticated', 'authenticated'), (pg_temp.k('02'), 'brand74@test.local', 'authenticated', 'authenticated'), (pg_temp.k('03'), 'other74@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 74', 'shop-74', 'growth', pg_temp.k('01'), 'active'), (pg_temp.k('a2'), 'ร้านอื่น 74', 'shop-74b', 'growth', pg_temp.k('03'), 'active');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หนึ่ง', 'ONE'), (pg_temp.k('b2'), pg_temp.k('a1'), 'สอง', 'TWO');
insert into public.role_assignments (tenant_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('02'), 'brand_manager', 'permanent');
insert into public.menu_categories (id, tenant_id, name) values (pg_temp.k('c1'), pg_temp.k('a1'), 'ผัด');
insert into public.menu_items (id, tenant_id, category_id, name, price, station_key) values
  (pg_temp.k('d1'), pg_temp.k('a1'), pg_temp.k('c1'), 'กะเพราหมู', 60, 'wok'), (pg_temp.k('d2'), pg_temp.k('a1'), pg_temp.k('c1'), 'ข้าวผัด', 50, 'wok'), (pg_temp.k('d9'), pg_temp.k('a2'), null, 'ของร้านอื่น', 10, null);
insert into public.ai_apps (id, tenant_id, branch_id, user_id, client_id, client_name, scopes) values
  (pg_temp.k('e1'), pg_temp.k('a1'), null, pg_temp.k('01'), 'https://ai.test/1.json', 'Claude', '{shop.read,menu.write,promo.write}'),
  (pg_temp.k('e2'), pg_temp.k('a1'), null, pg_temp.k('01'), 'https://ai.test/2.json', 'Reader', '{shop.read}'),
  (pg_temp.k('e3'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('01'), 'https://ai.test/3.json', 'Branch', '{shop.read,menu.write}');
insert into public.ai_tokens (token_hash, app_id, kind, expires_at) values
  (pg_temp.h('full'), pg_temp.k('e1'), 'access', now() + interval '1 hour'), (pg_temp.h('read'), pg_temp.k('e2'), 'access', now() + interval '1 hour'), (pg_temp.h('branch'), pg_temp.k('e3'), 'access', now() + interval '1 hour');
insert into public.api_keys (tenant_id, name, token_hash, tail) values (pg_temp.k('a1'), 'key', pg_temp.h('key'), 'aaaa');

select throws_ok($$ select pg_temp.propose('read', 'prices', pg_temp.price('d1', 65)) $$, 'PT403', null, 'an app that only reads can''t propose');
select throws_ok($$ select pg_temp.propose('key', 'prices', pg_temp.price('d1', 65)) $$, 'PT403', null, 'nor can an API key');
select throws_ok($$ select pg_temp.propose('branch', 'prices', pg_temp.price('d1', 65)) $$, 'PT403', null, 'an app of one branch can''t change the shop''s prices');
select throws_ok($$ select pg_temp.propose('full', 'prices', pg_temp.price('d9', 1)) $$, 'P0001', null, 'another shop''s dish is not found');
select throws_ok($$ select pg_temp.propose('full', 'prices', pg_temp.price('d1', 60)) $$, 'P0001', null, 'nothing to change is said');
select is(public.mcp_shop(pg_temp.h('key')) -> 'scopes', '["shop.read"]', 'an API key reads');

-- Small: applies itself, is written as the owner's through the app, and can be undone.
select isnt(pg_temp.propose('full', 'prices', pg_temp.price('d1', 65)), null, 'a small price change is proposed');
select is((select price from public.menu_items where id = pg_temp.k('d1')), 60.00, 'and changes nothing yet');
select is((select needs_owner from public.ai_changes where id = pg_temp.last()), false, 'it does not need the owner');
select throws_ok(format('select public.apply_ai_change(%L, %L)', pg_temp.h('read'), pg_temp.last()), 'PT404', null, 'another app can''t apply it');
select is(public.apply_ai_change(pg_temp.h('full'), pg_temp.last()) ->> 'status', 'applied', 'the app applies it');
select is((select price from public.menu_items where id = pg_temp.k('d1')), 65.00, 'the price changed');
select is((select (actor_user_id, channel)::text from public.audit_log where row_id = pg_temp.k('d1')::text and action = 'update' order by id desc limit 1), (pg_temp.k('01'), 'ai:Claude'::text)::text, 'the history names the owner and the app');
select is((select count(*)::int from public.notifications where user_id = pg_temp.k('01') and kind = 'ai_change'), 1, 'the owner is told');
select throws_ok(format('select public.apply_ai_change(%L, %L)', pg_temp.h('full'), pg_temp.last()), 'P0001', null, 'once only');
select is((public.propose_ai_change(pg_temp.h('full'), 'prices', jsonb_build_object('items', pg_temp.price('d1', 70))) ->> 'needsOwner')::boolean, true, 'the same dish again today needs the owner');
select is(public.undo_ai_change(pg_temp.h('full'), (select id from public.ai_changes where status = 'applied')) ->> 'status', 'undone', 'the app undoes its own');
select is((select price from public.menu_items where id = pg_temp.k('d1')), 60.00, 'the old price is back');

-- Someone else changed it in between.
select pg_temp.propose('full', 'prices', pg_temp.price('d2', 55));
update public.menu_items set price = 52 where id = pg_temp.k('d2');
select throws_ok(format('select public.apply_ai_change(%L, %L)', pg_temp.h('full'), (select id from public.ai_changes where rows @> jsonb_build_array(jsonb_build_object('id', pg_temp.k('d2'))))), 'PT409', null, 'a change made meanwhile is not overwritten');

-- Big: the owner alone.
select pg_temp.propose('full', 'prices', pg_temp.price('d2', 100));
create temp table big on commit drop as select id from public.ai_changes where rows -> 0 -> 'after' ->> 'price' = '100.00';
grant select on big to authenticated;
select throws_ok(format('select public.apply_ai_change(%L, %L)', pg_temp.h('full'), (select id from big)), 'PT403', null, 'the app can''t apply a big change');
select pg_temp.login(pg_temp.k('02'));
select throws_ok(format('select public.decide_ai_change(%L, %L)', (select id from big), 'approve'), 'PT403', null, 'nor can a manager');
reset role;
select pg_temp.login(pg_temp.k('01'));
select is(public.decide_ai_change((select id from big), 'approve') ->> 'status', 'applied', 'the owner approves');
select is((select price from public.menu_items where id = pg_temp.k('d2')), 100.00, 'and it is done');
select is(public.edit_history(pg_temp.k('a1'), current_date - 1, current_date + 1, p_size => 1) -> 'rows' -> 0 ->> 'viaAi', 'Claude', 'the edit history shows the app');
reset role;
select throws_ok(format('select public.undo_ai_change(%L, %L)', pg_temp.h('full'), (select id from big)), 'PT403', null, 'the app can''t take back what the owner approved');
select pg_temp.login(pg_temp.k('01'));
select is(public.decide_ai_change((select id from big), 'undo') ->> 'status', 'undone', 'the owner can');
reset role;

-- Sold out, one branch or all.
select is(jsonb_array_length(public.propose_ai_change(pg_temp.h('branch'), 'sold_out', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', pg_temp.k('d1'), 'state', 'today')))) -> 'rows'), 1, 'an app of one branch reaches that branch');
select public.apply_ai_change(pg_temp.h('branch'), (select id from public.ai_changes where kind = 'sold_out'));
select is(app.sold_out_state(pg_temp.k('b1'), pg_temp.k('d1')) || app.sold_out_state(pg_temp.k('b2'), pg_temp.k('d1')), 'todayavailable', 'sold out there only');

-- New dishes.
select pg_temp.propose('full', 'add_dishes', '[{"name":"กะเพราไก่","category":"ผัด","price":55},{"name":"ชาเย็น","category":"เครื่องดื่ม","price":35}]');
create temp table dish on commit drop as select public.apply_ai_change(pg_temp.h('full'), (select id from public.ai_changes where kind = 'add_dishes')) as r;
select is((select string_agg(m.name || '/' || c.name || '/' || coalesce(m.station_key, '-'), ' ' order by m.price desc) from public.menu_items m join public.menu_categories c on c.id = m.category_id where m.name in ('กะเพราไก่', 'ชาเย็น') and m.active), 'กะเพราไก่/ผัด/wok ชาเย็น/เครื่องดื่ม/-', 'dishes, category and kitchen are set');
select throws_ok($$ select pg_temp.propose('full', 'add_dishes', '[{"name":"ชาเย็น","category":"x","price":1}]') $$, 'P0001', null, 'not twice');
select public.undo_ai_change(pg_temp.h('full'), (select id from public.ai_changes where kind = 'add_dishes'));
select is((select bool_or(active) from public.menu_items where name in ('กะเพราไก่', 'ชาเย็น')), false, 'undoing takes them off the menu');

-- A promotion always waits for the owner.
select is((public.propose_ai_change(pg_temp.h('full'), 'promotion', '{"items":[{"name":"ลดบ่าย","kind":"percent","value":10,"code":"bai10"}]}') ->> 'needsOwner')::boolean, true, 'a promotion needs the owner');
select pg_temp.login(pg_temp.k('01'));
select public.decide_ai_change((select (x ->> 'id')::uuid from jsonb_array_elements(public.ai_changes_of(pg_temp.k('a1'))) x where x ->> 'kind' = 'promotion'), 'approve');
reset role;
select is((select p.value || c.code from public.promotions p join public.promotion_codes c on c.promotion_id = p.id where p.tenant_id = pg_temp.k('a1')), '10.00BAI10', 'approved, it is there with its code');
update public.ai_changes set decided_at = now() - interval '8 days' where kind = 'promotion';
select pg_temp.login(pg_temp.k('01'));
select throws_ok(format('select public.decide_ai_change(%L, %L)', (select (x ->> 'id')::uuid from jsonb_array_elements(public.ai_changes_of(pg_temp.k('a1'))) x where x ->> 'kind' = 'promotion'), 'undo'), 'P0001', null, 'not undone after a week');
select throws_ok($$ select * from public.ai_changes $$, '42501', null, 'nobody reads the table itself');
reset role;
update public.ai_changes set expires_at = now() where status = 'proposed';
select throws_ok(format('select public.apply_ai_change(%L, %L)', pg_temp.h('full'), (select id from public.ai_changes where status = 'proposed' and not needs_owner limit 1)), 'P0001', null, 'a proposal expires');
update public.ai_apps set revoked_at = now() where id = pg_temp.k('e1');
select throws_ok($$ select pg_temp.propose('full', 'prices', pg_temp.price('d1', 61)) $$, 'PT401', null, 'a disconnected app does nothing');
select * from finish();
rollback;
