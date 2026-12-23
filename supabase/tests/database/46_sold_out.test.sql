-- pgTAP: floor and kitchen staff mark dishes sold out at their own branch, for today or until brought
-- back; prices stay; new orders with a sold-out dish are refused by name; every change is in the audit log.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.id(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000460' || p)::uuid $$;
grant execute on function pg_temp.login(uuid), pg_temp.id(text) to authenticated;

insert into auth.users (id, email) select pg_temp.id(x), x || '46@shop.test' from unnest(array['a0', 'a1', 'c0', 'c1', 'c2', 'c3', 'c4']) x;
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  (pg_temp.id('f0'), 'ร้าน 46', 'shop-46', 'growth', pg_temp.id('a0')), (pg_temp.id('f1'), 'ร้านอื่น', 'other-46', 'growth', pg_temp.id('a1'));
insert into public.branches (id, tenant_id, name, code) values
  (pg_temp.id('b0'), pg_temp.id('f0'), 'หลัก', 'ONE'), (pg_temp.id('b1'), pg_temp.id('f0'), 'สอง', 'TWO');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  (pg_temp.id('f0'), pg_temp.id('c0'), 'cashier', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c1'), 'waiter', pg_temp.id('b0')),
  (pg_temp.id('f0'), pg_temp.id('c2'), 'kitchen', pg_temp.id('b0')), (pg_temp.id('f0'), pg_temp.id('c3'), 'area_manager', pg_temp.id('b0')),
  (pg_temp.id('f0'), pg_temp.id('c4'), 'waiter', pg_temp.id('b1'));
insert into public.menu_items (id, tenant_id, name, price, active) values
  (pg_temp.id('10'), pg_temp.id('f0'), 'ข้าวผัด', 50, true), (pg_temp.id('11'), pg_temp.id('f0'), 'ชาเย็น', 40, true),
  (pg_temp.id('12'), pg_temp.id('f0'), 'เลิกขาย', 40, false), (pg_temp.id('13'), pg_temp.id('f1'), 'ของร้านอื่น', 40, true);
insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price, station_key)
values (pg_temp.id('f0'), pg_temp.id('b0'), pg_temp.id('10'), 55, 'hot');
insert into public.dining_tables (id, tenant_id, branch_id, label, qr_token) values (pg_temp.id('d0'), pg_temp.id('f0'), pg_temp.id('b0'), 'T1', pg_temp.id('d9'));

create function pg_temp.menu(p_item text, p_branch text default 'b0') returns text language sql as $$
  select concat_ws('/', available::text, sold_out::text, (sold_out_on is not null)::text, price::int) from public.branch_menu
   where branch_id = pg_temp.id(p_branch) and menu_item_id = pg_temp.id(p_item)
$$;
create function pg_temp.sync(p_order text, p_items text[]) returns text language sql as $$
  select string_agg(inserted::text, ',') from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', pg_temp.id(p_order), 'tenant_id', pg_temp.id('f0'), 'branch_id', pg_temp.id('b0'),
                                'channel', 'takeaway', 'client_created_at', now() - interval '1 hour'),
    'items', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', pg_temp.id(i), 'name', 'x', 'qty', 1, 'unit_price', 0))
                from unnest(p_items) i))))
$$;
create function pg_temp.audits() returns int language sql security definer as $$
  select count(*)::int from public.audit_log where table_name = 'menu_item_branch_overrides' and tenant_id = pg_temp.id('f0')
$$;
grant execute on function pg_temp.menu(text, text), pg_temp.sync(text, text[]), pg_temp.audits() to authenticated;
create temp table seen as select pg_temp.audits() as n;
grant select on seen to authenticated;

select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.menu('10'), 'true/false/false/55', 'on sale at the branch price');
select is(pg_temp.sync('e0', array['10', '11']), 'true', 'an order before anything sold out');
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), 'until_back'), 'until_back', 'a cashier marks a dish sold out');
select is(pg_temp.menu('10'), 'false/true/false/55', 'sold out, the branch price kept');
select is(pg_temp.menu('10', 'b1'), 'true/false/false/50', 'the other branch still sells it');
select throws_ok($$ select pg_temp.sync('e1', array['10', '11']) $$, 'P0001', 'ข้าวผัด หมดแล้ว กรุณาเอาออกจากรายการแล้วส่งใหม่',
  'a new order with it is refused by name');
select is((select count(*)::int from public.table_sessions where id = pg_temp.id('e1')), 0, 'and leaves nothing behind');
select is(pg_temp.sync('e1', array['11']), 'true', 'the same order goes through without it');
select is(pg_temp.sync('e0', array['10', '11']), 'false', 'resending an order stored earlier is still acknowledged');
with changed as (update public.menu_item_branch_overrides set price = 1 returning 1)
select is((select count(*)::int from changed), 0, 'a cashier still cannot change prices');

select pg_temp.login(pg_temp.id('c1'));
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), 'available'), 'available', 'a waiter brings it back');
select is(pg_temp.menu('10'), 'true/false/false/55', 'on sale again at the branch price');
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b1'), pg_temp.id('10'), 'today') $$, 'PT404', null, 'not at another branch');
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('12'), 'today') $$, 'PT404', null, 'not a dish the brand has switched off');
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('13'), 'today') $$, 'PT404', null, 'nor another shop''s');
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), null) $$, '22023', null, 'nor an unknown state');

select pg_temp.login(pg_temp.id('c2'));
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('11'), 'today'), 'today', 'the kitchen marks one for today');
select is(pg_temp.menu('11'), 'false/true/true/40', 'sold out for today');
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('11'), 'today'), 'today', 'tapping twice is fine');
select is(pg_temp.audits() - (select n from seen), 3, 'one audit line per real change');
reset role;
select is((select actor_user_id::text || (new_data ->> 'available') || (new_data ->> 'menu_item_id') from public.audit_log
            where table_name = 'menu_item_branch_overrides' and tenant_id = pg_temp.id('f0') order by id desc limit 1),
  pg_temp.id('c2')::text || 'false' || pg_temp.id('11'), 'saying who, what and which dish');

select pg_temp.login(pg_temp.id('c3'));
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), 'today'), 'today', 'an area manager too');
select pg_temp.login(pg_temp.id('c4'));
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), 'available') $$, 'PT404', null, 'staff of another branch cannot');
select pg_temp.login(pg_temp.id('a1'));
select throws_ok($$ select public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('10'), 'available') $$, 'PT404', null, 'nor another shop''s owner');
reset role;

-- The customer's page.
insert into public.table_sessions (id, tenant_id, branch_id, label) values (pg_temp.id('50'), pg_temp.id('f0'), pg_temp.id('b0'), 'T1');
insert into public.table_session_tables (tenant_id, session_id, table_id) values (pg_temp.id('f0'), pg_temp.id('50'), pg_temp.id('d0'));
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is(jsonb_array_length(public.qr_menu('00000000-0000-0000-0000-0000000460d9') -> 'items'), 0, 'QR: nothing left to order');
select is(jsonb_array_length(public.qr_menu('00000000-0000-0000-0000-0000000460d9') -> 'soldOutItems'), 2, 'sold-out dishes are listed apart, the switched-off one is not');
select throws_like($$ select public.qr_place_order('00000000-0000-0000-0000-0000000460d9', gen_random_uuid(), jsonb_build_array(jsonb_build_object(
  'id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-000000046011', 'qty', 1))) $$, 'ชาเย็น หมดแล้ว%', 'and refused by name');
select ok(not has_function_privilege('public.set_item_sold_out(uuid, uuid, text)', 'execute'), 'customers cannot change it');
reset role;

-- The next business day.
update public.menu_item_branch_overrides set sold_out_on = app.branch_today(branch_id) - 1 where tenant_id = pg_temp.id('f0');
select pg_temp.login(pg_temp.id('c0'));
select is(pg_temp.menu('11'), 'true/false/false/40', 'sold out for today comes back by itself');
select is(pg_temp.sync('e2', array['10', '11']), 'true', 'and can be ordered');
select is(public.set_item_sold_out(pg_temp.id('b0'), pg_temp.id('11'), 'today'), 'today', 'and may sell out again');
select is(pg_temp.menu('11'), 'false/true/true/40', 'for the new day');

select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'menu_item_branch_overrides'),
  'other devices hear about it');

select * from finish();
rollback;
