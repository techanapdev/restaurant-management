-- pgTAP: dashboard series for charts, and best-sellers counted per menu item.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.login(uuid) to authenticated;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000002', 'owner@t.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'T', 'tt-1', 'growth', '00000000-0000-0000-0000-000000000002');
insert into public.branches (id, tenant_id, name, code)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1');
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at) values
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 100, now()),
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 40, now() - interval '2 days'),
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 70, now() - interval '8 days');
insert into public.menu_items (id, tenant_id, name, price)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'กะเพรา', 60);
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price) values
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001', 'กะเพรา', 1, 60),
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001', 'กะเพรา · เผ็ดน้อย, ไข่ดาว', 2, 70);

select pg_temp.login('00000000-0000-0000-0000-000000000002');
create temp table o as select public.brand_overview('10000000-0000-0000-0000-000000000001', 7) as j;
create temp table t as select public.branch_today('20000000-0000-0000-0000-000000000001') as j;

select is((select jsonb_array_length(j -> 'daily') from o), 7, 'one daily row per day of the period');
select is((select sum((d ->> 'sales')::numeric) from o, jsonb_array_elements(j -> 'daily') d), 140::numeric,
  'daily sales add up to the period, excluding the earlier period');
select is((select (j ->> 'previous_sales')::numeric from o), 70::numeric, 'previous period sales for the delta');
select is((select j -> 'daily' -> -1 ->> 'sales' from o)::numeric, 100::numeric, 'today is the last row');
select is((select jsonb_array_length(j -> 'top_items') from o), 1, 'a dish with options is one best-seller row');
select is((select j -> 'top_items' -> 0 from o), '{"name": "กะเพรา", "qty": 3, "sales": 200}'::jsonb,
  'best-seller uses the menu name, total quantity and sales');
select is((select jsonb_array_length(j -> 'hourly') from t), 24, 'branch hourly series covers 24 hours');
select is((select sum((h ->> 'sales')::numeric) from t, jsonb_array_elements(j -> 'hourly') h), 100::numeric,
  'hourly sales add up to today');
reset role;

select * from finish();
rollback;
