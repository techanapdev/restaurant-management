-- pgTAP: a new shop starts from its type's template, and an order taken
-- without a table (cafe: pay first, eat in) gets a counter party.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000006a', 'setup6@platform.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-00000000006a', 'setup');

select pg_temp.login('00000000-0000-0000-0000-00000000006a');
select public.create_tenant('คาเฟ่', 'tpl-cafe', 'starter', 'cafe-owner@shop.test', 'cafe');
select public.create_tenant('ตามสั่ง', 'tpl-mto', 'starter', 'mto-owner@shop.test', 'made_to_order');
select public.create_tenant('ชาบู', 'tpl-shabu', 'starter', 'shabu-owner@shop.test', 'shabu');
select pg_temp.logout();

create temp view shop as
  select t.slug, t.id as tenant_id, b.id as branch_id, b.settings
    from public.tenants t join public.branches b on b.tenant_id = t.id
   where t.slug like 'tpl-%';
grant select on shop to authenticated;

select is((select count(*)::int from public.menu_categories c join shop s on s.tenant_id = c.tenant_id where s.slug = 'tpl-cafe'),
  4, 'a cafe starts with its four menu categories');
select is((select array_agg(k.key order by k.key) from public.kitchen_stations k join shop s on s.branch_id = k.branch_id where s.slug = 'tpl-mto'),
  array['bar', 'hot'], 'made-to-order gets a hot kitchen and a drinks station');
select is((select settings #>> '{payTiming,dine_in}' from shop where slug = 'tpl-cafe'), 'before',
  'a cafe takes payment first, also for eat-in');
select is((select settings #>> '{qr,enabled}' from shop where slug = 'tpl-cafe'), 'false', 'a cafe has QR ordering off');
select is((select array_agg(distinct settings #>> '{qr,confirmFirst}') from shop), array['true'],
  'every new shop has staff accept a visit''s first sticker order');
select is((select settings #>> '{billing,serviceChargeRate}' from shop where slug = 'tpl-shabu'), '0.1',
  'shabu charges 10% service');
select ok((select not active and price_adult = 0 and duration_minutes = 120
             from public.buffet_packages p join shop s on s.tenant_id = p.tenant_id where s.slug = 'tpl-shabu'),
  'shabu gets a buffet package, switched off until priced');
select is((select count(*)::int from public.buffet_packages p join shop s on s.tenant_id = p.tenant_id where s.slug = 'tpl-mto'),
  0, 'made-to-order gets no buffet package');
select is((select array_agg(name order by sort) from public.menu_categories c join shop s on s.tenant_id = c.tenant_id where s.slug = 'tpl-shabu')::text,
  (select categories::text from public.shop_templates where business_type = 'shabu'), 'categories keep the template order');

-- Counter eat-in: the cafe's owner-to-be is not set up yet, so use a cashier there.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000006c', 'cashier6@shop.test');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
select tenant_id, '00000000-0000-0000-0000-00000000006c', 'cashier', branch_id from shop where slug = 'tpl-cafe';
insert into public.menu_items (id, tenant_id, name, price, station_key)
select '00000000-0000-0000-0000-0000000006e1', tenant_id, 'ลาเต้', 65, 'bar' from shop where slug = 'tpl-cafe';

select pg_temp.login('00000000-0000-0000-0000-00000000006c');
select lives_ok(format($$
  select * from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', '00000000-0000-0000-0000-0000000006f1', 'tenant_id', %L, 'branch_id', %L,
                                'channel', 'dine_in', 'pay_timing', 'before'),
    'items', jsonb_build_array(jsonb_build_object('id', '00000000-0000-0000-0000-0000000006f2',
                                'menu_item_id', '00000000-0000-0000-0000-0000000006e1', 'qty', 1)))))
$$, (select tenant_id from shop where slug = 'tpl-cafe'), (select branch_id from shop where slug = 'tpl-cafe')),
  'a cashier takes an eat-in order at the counter, without a table');
select pg_temp.logout();

select is((select session_id from public.orders where id = '00000000-0000-0000-0000-0000000006f1'),
  '00000000-0000-0000-0000-0000000006f1'::uuid, 'it gets its own counter party, so it can be billed');
select alike((select label from public.table_sessions where id = '00000000-0000-0000-0000-0000000006f1'), 'ทานที่ร้าน #%',
  'labelled as eat-in');

select * from finish();
rollback;
