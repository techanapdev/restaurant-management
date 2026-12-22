-- pgTAP: takeaway and delivery prices. The database prices each line for
-- its order's channel; branch overrides win; empty means the dine-in price.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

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
  ('00000000-0000-0000-0000-00000000007a', 'owner7@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000007f0', 'ร้านเจ็ด', 'shop-seven', 'growth', '00000000-0000-0000-0000-00000000007a');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000007b0', '00000000-0000-0000-0000-0000000007f0', 'สาขาเจ็ด', 'SEVEN'),
  ('00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007f0', 'สาขาเจ็ดสนามบิน', 'SEVEN2');

-- The owner sets prices through RLS (menu.write) like the menu editor does.
select pg_temp.login('00000000-0000-0000-0000-00000000007a');
select lives_ok($$ insert into public.menu_items (id, tenant_id, name, price, takeaway_price, delivery_price) values
  ('00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-0000000007f0', 'ข้าวมันไก่', 50, 55, 65),
  ('00000000-0000-0000-0000-0000000007e2', '00000000-0000-0000-0000-0000000007f0', 'น้ำเปล่า', 10, null, null),
  ('00000000-0000-0000-0000-0000000007e3', '00000000-0000-0000-0000-0000000007f0', 'ค่ากล่อง', 5, null, null) $$,
  'the owner sets dine-in, takeaway and delivery prices');
select lives_ok($$ insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price, delivery_price) values
  ('00000000-0000-0000-0000-0000000007f0', '00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007e1', 60, 70),
  ('00000000-0000-0000-0000-0000000007f0', '00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007e2', 15, null) $$,
  'and branch overrides at the airport branch');
select throws_ok($$ update public.menu_items set takeaway_price = -1 where id = '00000000-0000-0000-0000-0000000007e1' $$,
  '23514', null, 'prices cannot be negative');
select pg_temp.logout();

create function pg_temp.place(p_order uuid, p_branch uuid, p_channel text, p_item uuid, p_line uuid) returns numeric
language sql as $$
  select null::void from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '00000000-0000-0000-0000-0000000007f0',
                                'branch_id', p_branch, 'channel', p_channel),
    'items', jsonb_build_array(jsonb_build_object('id', p_line, 'menu_item_id', p_item, 'qty', 1, 'unit_price', 1)))));
  select unit_price from public.order_items where id = p_line;
$$;
grant execute on function pg_temp.place to authenticated;

-- The owner can take orders at both branches.
select pg_temp.login('00000000-0000-0000-0000-00000000007a');
select is(pg_temp.place('00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-0000000007b0', 'dine_in',
  '00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-000000000711'), 50.00::numeric, 'dine-in pays the base price');
select is(pg_temp.place('00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-0000000007b0', 'takeaway',
  '00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-000000000712'), 55.00::numeric, 'takeaway pays the takeaway price');
select is(pg_temp.place('00000000-0000-0000-0000-000000000703', '00000000-0000-0000-0000-0000000007b0', 'delivery',
  '00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-000000000713'), 65.00::numeric, 'delivery pays the delivery price');
select is(pg_temp.place('00000000-0000-0000-0000-000000000704', '00000000-0000-0000-0000-0000000007b0', 'delivery',
  '00000000-0000-0000-0000-0000000007e2', '00000000-0000-0000-0000-000000000714'), 10.00::numeric, 'no delivery price: the dine-in price');
select is(pg_temp.place('00000000-0000-0000-0000-000000000705', '00000000-0000-0000-0000-0000000007b1', 'delivery',
  '00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-000000000715'), 70.00::numeric, 'a branch delivery override wins');
select is(pg_temp.place('00000000-0000-0000-0000-000000000706', '00000000-0000-0000-0000-0000000007b1', 'takeaway',
  '00000000-0000-0000-0000-0000000007e2', '00000000-0000-0000-0000-000000000716'), 15.00::numeric,
  'no takeaway price anywhere: the branch''s own base price');
select pg_temp.logout();

select * from finish();
rollback;
