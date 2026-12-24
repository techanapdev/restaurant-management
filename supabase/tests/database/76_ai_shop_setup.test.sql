-- pgTAP: a whole shop start, prepared by an AI app, approved and taken back by the owner.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('76000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;
create function pg_temp.start(extra jsonb default '{}') returns jsonb language sql immutable as $$ select '{
  "stations": [{"key":"hot","name":"ครัวร้อน"},{"key":"bar","name":"เครื่องดื่ม"}],
  "dishes": [{"name":"กะเพราหมู","category":"กะเพรา","price":60,"station_key":"hot"},{"name":"ชาเย็น","category":"เครื่องดื่ม","price":25,"station_key":"bar"}],
  "options": [{"name":"เพิ่มไข่","min":0,"max":1,"options":[{"name":"ไข่ดาว","price":10}],"dishes":["กะเพราหมู"]}],
  "room": {"name":"ในร้าน","width":600,"height":500,"elements":[{"kind":"kitchen","assetId":null,"label":"ครัว","color":null,"x":300,"y":80,"w":600,"h":160,"rotation":0}],
           "tables":[{"label":"T1","seats":4,"shape":"rect","x":200,"y":350,"w":120,"h":80,"rotation":0},{"label":"T2","seats":2,"shape":"round","x":420,"y":350,"w":70,"h":70,"rotation":0}]}}'::jsonb || extra $$;

insert into auth.users (id, email, aud, role) values (pg_temp.k('01'), 'owner76@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values (pg_temp.k('a1'), 'ร้าน 76', 'shop-76', 'growth', pg_temp.k('01'), 'active');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หลัก', 'MAIN');
insert into public.kitchen_stations (tenant_id, branch_id, key, name) values (pg_temp.k('a1'), pg_temp.k('b1'), 'bar', 'บาร์เดิม');
insert into public.ai_apps (id, tenant_id, user_id, client_id, client_name, scopes) values
  (pg_temp.k('e1'), pg_temp.k('a1'), pg_temp.k('01'), 'https://ai.test/1.json', 'Claude', '{shop.read,setup.write}'), (pg_temp.k('e2'), pg_temp.k('a1'), pg_temp.k('01'), 'https://ai.test/2.json', 'Menu', '{shop.read,menu.write}');
insert into public.ai_tokens (token_hash, app_id, kind, expires_at) values (pg_temp.h('setup'), pg_temp.k('e1'), 'access', now() + interval '1 hour'), (pg_temp.h('menu'), pg_temp.k('e2'), 'access', now() + interval '1 hour');

select throws_ok($$ select public.propose_shop_setup(pg_temp.h('menu'), pg_temp.k('b1'), pg_temp.start()) $$, 'PT403', null, 'needs its own leave');
select throws_ok($$ select public.propose_shop_setup(pg_temp.h('setup'), gen_random_uuid(), pg_temp.start()) $$, 'PT404', null, 'a branch of this shop');
select throws_ok($$ select public.propose_shop_setup(pg_temp.h('setup'), pg_temp.k('b1'), pg_temp.start('{"stations":[]}')) $$, 'P0001', 'ไม่มีจุดครัว hot', 'a dish needs its station');
select throws_ok($$ select public.propose_shop_setup(pg_temp.h('setup'), pg_temp.k('b1'), pg_temp.start('{"dishes":[]}')) $$, 'P0001', null, 'choices need their dish');

create temp table s on commit drop as select public.propose_shop_setup(pg_temp.h('setup'), pg_temp.k('b1'), pg_temp.start()) as j;
grant select on s to authenticated;
select is((select jsonb_array_length(j -> 'rows') from s), 5, 'the station there is is left alone');
select is((select (j ->> 'needsOwner')::boolean from s), true, 'only the owner approves');
select throws_ok($$ select public.apply_ai_change(pg_temp.h('setup'), (select (j ->> 'id')::uuid from s)) $$, 'PT403', null, 'not the app');
select is((select count(*)::int from public.menu_items where tenant_id = pg_temp.k('a1')), 0, 'nothing yet');

select pg_temp.login(pg_temp.k('01'));
select is(public.decide_ai_change((select (j ->> 'id')::uuid from s), 'approve') ->> 'status', 'applied', 'approved');
reset role;
select is((select string_agg(m.name || '/' || c.name || '/' || m.station_key, ' ' order by m.sort) from public.menu_items m join public.menu_categories c on c.id = m.category_id where m.tenant_id = pg_temp.k('a1')), 'กะเพราหมู/กะเพรา/hot ชาเย็น/เครื่องดื่ม/bar', 'dishes in place');
select is((select string_agg(name, ',' order by key) from public.kitchen_stations where branch_id = pg_temp.k('b1')), 'บาร์เดิม,ครัวร้อน', 'stations');
select is((select g.name || ':' || o.name || ':' || m.name from public.modifier_groups g join public.modifier_options o on o.group_id = g.id join public.menu_item_modifier_groups l on l.group_id = g.id join public.menu_items m on m.id = l.menu_item_id where g.tenant_id = pg_temp.k('a1')), 'เพิ่มไข่:ไข่ดาว:กะเพราหมู', 'choices on their dish');
select is((select string_agg(label || seats || zone, ',' order by label) from public.dining_tables where branch_id = pg_temp.k('b1') and active), 'T14ในร้าน,T22ในร้าน', 'tables in the room');
select is(public.api_setup(pg_temp.h('setup')) -> 'branches' -> 0 -> 'tables', '["T1", "T2"]', 'and the app sees them');
select throws_ok($$ select public.propose_shop_setup(pg_temp.h('setup'), pg_temp.k('b1'), pg_temp.start()) $$, 'P0001', null, 'not twice');

select pg_temp.login(pg_temp.k('01'));
create temp table seat on commit drop as select public.open_table_session(pg_temp.k('b1'), array[(select id from public.dining_tables where label = 'T1' and branch_id = pg_temp.k('b1'))], 2, 0, null) as id;
select throws_ok($$ select public.decide_ai_change((select (j ->> 'id')::uuid from s), 'undo') $$, 'P0001', null, 'not taken back while guests sit there');
reset role;
update public.table_sessions set status = 'closed', closed_at = now() where branch_id = pg_temp.k('b1');
select pg_temp.login(pg_temp.k('01'));
select is(public.decide_ai_change((select (j ->> 'id')::uuid from s), 'undo') ->> 'status', 'undone', 'then it is');
reset role;
select is((select count(*)::int from public.menu_items where tenant_id = pg_temp.k('a1') and active) + (select count(*)::int from public.modifier_groups where tenant_id = pg_temp.k('a1') and active)
  + (select count(*)::int from public.dining_tables where branch_id = pg_temp.k('b1') and active) + (select count(*)::int from public.floor_areas where branch_id = pg_temp.k('b1')), 0, 'all of it');
select is((select string_agg(name, ',') from public.kitchen_stations where branch_id = pg_temp.k('b1')), 'บาร์เดิม', 'and the old station stays');
select lives_ok($$ select public.propose_shop_setup(pg_temp.h('setup'), pg_temp.k('b1'), pg_temp.start()) $$, 'and it can be prepared again');
select * from finish();
rollback;
