-- pgTAP: takeaway orders get a counter session and are paid through checkout.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@k.test'),
  ('00000000-0000-0000-0000-000000000003', 'cashier@k.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'K', 'kk-1', 'growth', '00000000-0000-0000-0000-000000000001');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'cashier', '20000000-0000-0000-0000-000000000001');
insert into public.menu_items (id, tenant_id, name, price) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Noodles', 60);

create function pg_temp.order_json(p_id text, p_channel text, p_session text default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_id, 'tenant_id', '10000000-0000-0000-0000-000000000001',
                                'branch_id', '20000000-0000-0000-0000-000000000001', 'channel', p_channel,
                                'session_id', p_session, 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '30000000-0000-0000-0000-000000000001',
                                                  'name', 'Noodles', 'qty', 2, 'unit_price', 60))))
$$;
grant execute on function pg_temp.order_json to authenticated;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((select inserted from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-00000000abcd', 'takeaway'))), true,
  'takeaway order stored');
select is((select (s.label, s.status, o.session_id = s.id)::text from public.table_sessions s join public.orders o on o.id = s.id
            where s.id = '60000000-0000-0000-0000-00000000abcd'), '("กลับบ้าน #ABCD",open,t)', 'it gets its own counter session');
select is((select inserted from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-00000000abcd', 'takeaway'))), false,
  'resend is acknowledged');
select is((select count(*)::int from public.table_sessions), 1, '... without a second session');
select is((select session_id from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-000000000002', 'dine_in')) r
             join public.orders o on o.id = r.order_id), null, 'dine-in without a table gets no session');

-- Pay it at the counter.
select public.prepare_session_bill('60000000-0000-0000-0000-00000000abcd');
select is(public.record_payment(gen_random_uuid(),
  (select id from public.bills where session_id = '60000000-0000-0000-0000-00000000abcd'), 'cash', 120) ->> 'billStatus',
  'paid', 'counter bill paid in cash');
select is((select status::text from public.table_sessions where id = '60000000-0000-0000-0000-00000000abcd'), 'closed',
  'counter session closes when paid');
select is((select inserted from public.sync_orders(pg_temp.order_json('60000000-0000-0000-0000-00000000abcd', 'takeaway'))), false,
  'a resend after the party closed is still acknowledged, not rejected');
reset role;

select * from finish();
rollback;
