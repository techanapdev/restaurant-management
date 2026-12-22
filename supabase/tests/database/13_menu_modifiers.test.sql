-- pgTAP: modifier choices are checked and priced by the database; the stored
-- item carries the choices in its name and a snapshot.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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
grant execute on function pg_temp.login(uuid), pg_temp.logout() to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000008a', 'owner8@shop.test'),
  ('00000000-0000-0000-0000-00000000008b', 'cashier8@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000008f0', 'ร้านแปด', 'shop-eight', 'starter', '00000000-0000-0000-0000-00000000008a');
insert into public.branches (id, tenant_id, name, code)
values ('00000000-0000-0000-0000-0000000008b0', '00000000-0000-0000-0000-0000000008f0', 'สาขาแปด', 'EIGHT');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
values ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-00000000008b', 'cashier', '00000000-0000-0000-0000-0000000008b0');
insert into public.menu_items (id, tenant_id, name, price, station_key) values
  ('00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-0000000008f0', 'ชาเย็น', 40, 'bar'),
  ('00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-0000000008f0', 'ข้าวผัด', 60, 'hot');

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- Owner sets up groups ---------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000008a');
select lives_ok($$ insert into ids values ('sweet', public.save_modifier_group('00000000-0000-0000-0000-0000000008f0',
  '{"name":"ความหวาน","minSelect":1,"maxSelect":1,"options":[{"name":"หวานปกติ","price":0},{"name":"หวานน้อย","price":0}],
    "itemIds":["00000000-0000-0000-0000-0000000008e1"]}')) $$, 'the owner saves a required group on an item');
select lives_ok($$ insert into ids values ('topping', public.save_modifier_group('00000000-0000-0000-0000-0000000008f0',
  '{"name":"ท็อปปิ้ง","minSelect":0,"maxSelect":2,"options":[{"name":"ไข่ดาว","price":10},{"name":"ไข่เจียว","price":15},{"name":"กุ้ง","price":30}],
    "itemIds":["00000000-0000-0000-0000-0000000008e2"]}')) $$, 'and an optional priced group');
select throws_ok($$ select public.save_modifier_group('00000000-0000-0000-0000-0000000008f0',
  '{"name":"x","minSelect":0,"maxSelect":5,"options":[{"name":"a","price":0}]}') $$,
  'P0001', null, 'max cannot exceed the number of options');
select pg_temp.logout();

insert into ids select 'less', id from public.modifier_options where name = 'หวานน้อย' and tenant_id = '00000000-0000-0000-0000-0000000008f0';
insert into ids select 'fried', id from public.modifier_options where name = 'ไข่ดาว' and tenant_id = '00000000-0000-0000-0000-0000000008f0';
insert into ids select 'omelette', id from public.modifier_options where name = 'ไข่เจียว' and tenant_id = '00000000-0000-0000-0000-0000000008f0';
insert into ids select 'shrimp', id from public.modifier_options where name = 'กุ้ง' and tenant_id = '00000000-0000-0000-0000-0000000008f0';

select pg_temp.login('00000000-0000-0000-0000-00000000008b');
select throws_ok($$ select public.save_modifier_group('00000000-0000-0000-0000-0000000008f0',
  '{"name":"y","minSelect":0,"maxSelect":1,"options":[{"name":"a","price":0}]}') $$,
  'PT403', null, 'a cashier cannot edit modifiers');

create function pg_temp.order_with(p_order uuid, p_item uuid, p_line uuid, p_mods jsonb, p_price numeric default 1) returns void
language sql as $$
  select null::void from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '00000000-0000-0000-0000-0000000008f0',
                                'branch_id', '00000000-0000-0000-0000-0000000008b0', 'channel', 'takeaway'),
    'items', jsonb_build_array(jsonb_build_object('id', p_line, 'menu_item_id', p_item, 'qty', 1,
                                'unit_price', p_price, 'modifiers', p_mods)))))
$$;
grant execute on function pg_temp.order_with to authenticated;

select throws_like(
  $$ select pg_temp.order_with('00000000-0000-0000-0000-000000000801', '00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-000000000811', '[]') $$,
  '%ชาเย็น: เลือกความหวาน 1 อย่าง%', 'a required choice cannot be skipped');
select throws_like(format(
  $$ select pg_temp.order_with('00000000-0000-0000-0000-000000000802', '00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-000000000812', %L) $$,
  jsonb_build_array((select v from ids where k = 'fried'), (select v from ids where k = 'omelette'), (select v from ids where k = 'shrimp'))),
  '%เลือกท็อปปิ้ง 0-2 อย่าง%', 'no more than the group allows');
select throws_like(format(
  $$ select pg_temp.order_with('00000000-0000-0000-0000-000000000803', '00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-000000000813', %L) $$,
  jsonb_build_array((select v from ids where k = 'less'))),
  '%ตัวเลือกบางอย่างไม่มีแล้ว%', 'an option from another item''s group is refused');

select lives_ok(format(
  $$ select pg_temp.order_with('00000000-0000-0000-0000-000000000804', '00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-000000000814', %L, 1) $$,
  jsonb_build_array((select v from ids where k = 'fried'), jsonb_build_object('optionId', (select v from ids where k = 'shrimp')))),
  'a valid choice is accepted (ids or {optionId})');
select pg_temp.logout();

select is((select unit_price from public.order_items where id = '00000000-0000-0000-0000-000000000814'), 100.00::numeric,
  'the price is the menu price plus add-ons (60 + 10 + 30), not what the device said');
select is((select name from public.order_items where id = '00000000-0000-0000-0000-000000000814'), 'ข้าวผัด · ไข่ดาว, กุ้ง',
  'the stored name carries the choices for the kitchen and the bill');
select is((select jsonb_array_length(modifiers) from public.order_items where id = '00000000-0000-0000-0000-000000000814'), 2,
  'and a snapshot of each choice');

-- Editing a group later does not change old orders; removed options switch off.
select pg_temp.login('00000000-0000-0000-0000-00000000008a');
select public.save_modifier_group('00000000-0000-0000-0000-0000000008f0', jsonb_build_object(
  'id', (select v from ids where k = 'topping'), 'name', 'ท็อปปิ้ง', 'minSelect', 0, 'maxSelect', 1,
  'options', jsonb_build_array(jsonb_build_object('id', (select v from ids where k = 'fried'), 'name', 'ไข่ดาว', 'price', 12)),
  'itemIds', jsonb_build_array('00000000-0000-0000-0000-0000000008e2')));
select pg_temp.logout();
select is((select active from public.modifier_options where id = (select v from ids where k = 'shrimp')), false,
  'an option left out is switched off, not deleted');
select is((select unit_price from public.order_items where id = '00000000-0000-0000-0000-000000000814'), 100.00::numeric,
  'old orders keep their price');

select * from finish();
rollback;
