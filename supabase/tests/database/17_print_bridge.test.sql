-- pgTAP: print bridge. Orders queue one ticket per printer station only when
-- the branch has a bridge; a bridge sees only its own branch's jobs and only
-- with its token; setup needs branch.settings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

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
  ('00000000-0000-0000-0000-00000000008c', 'cashier8@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000008f0', 'ร้านแปด', 'shop-eight', 'growth', '00000000-0000-0000-0000-00000000008a');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000008b0', '00000000-0000-0000-0000-0000000008f0', 'สาขาแปด', 'EIGHT'),
  ('00000000-0000-0000-0000-0000000008b1', '00000000-0000-0000-0000-0000000008f0', 'สาขาแปดสอง', 'EIGHT2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-00000000008c', 'cashier', '00000000-0000-0000-0000-0000000008b0');
insert into public.kitchen_stations (id, tenant_id, branch_id, key, name, output) values
  ('00000000-0000-0000-0000-0000000008d1', '00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'hot', 'ครัวร้อน', 'screen'),
  ('00000000-0000-0000-0000-0000000008d2', '00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'bar', 'บาร์', 'screen');
insert into public.menu_items (id, tenant_id, name, price, station_key) values
  ('00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-0000000008f0', 'ผัดกะเพรา', 60, 'hot'),
  ('00000000-0000-0000-0000-0000000008e2', '00000000-0000-0000-0000-0000000008f0', 'ชาเย็น', 40, 'bar');

create function pg_temp.place(p_order uuid) returns void language sql as $$
  select null::void from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '00000000-0000-0000-0000-0000000008f0',
                                'branch_id', '00000000-0000-0000-0000-0000000008b0', 'channel', 'takeaway'),
    'items', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000008e1', 'qty', 2, 'unit_price', 1),
      jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000008e2', 'qty', 1, 'unit_price', 1)))));
$$;
grant execute on function pg_temp.place to authenticated;
create function pg_temp.jobs(p_kind text) returns bigint language sql security definer as $$
  select count(*) from public.print_jobs where branch_id = '00000000-0000-0000-0000-0000000008b0' and kind = p_kind
$$;
grant execute on function pg_temp.jobs to authenticated, anon;

-- Setup is for branch.settings.
select pg_temp.login('00000000-0000-0000-0000-00000000008c');
select throws_ok($$ select public.create_print_bridge('00000000-0000-0000-0000-0000000008b0', 'เครื่องหลังร้าน', repeat('a', 64)) $$,
  'PT403', null, 'a cashier cannot add a print bridge');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000008a');
select throws_ok($$ select public.set_station_printer('00000000-0000-0000-0000-0000000008d1', 'printer', '{"host":"192.168.1.50; rm -rf"}') $$,
  'P0001', null, 'printer hosts are checked');
select throws_ok($$ select public.set_station_printer('00000000-0000-0000-0000-0000000008d1', 'printer', null) $$,
  'P0001', null, 'a printer station needs an address');
select lives_ok($$ select public.set_station_printer('00000000-0000-0000-0000-0000000008d1', 'both', '{"host":"192.168.1.50","width":80}') $$,
  'the owner points the hot kitchen at a printer');

-- No bridge yet: nothing is queued (nobody would print it).
select pg_temp.place('00000000-0000-0000-0000-000000000801');
select is(pg_temp.jobs('kitchen'), 0::bigint, 'no jobs without a bridge');

select lives_ok($$ select public.create_print_bridge('00000000-0000-0000-0000-0000000008b0', 'เครื่องหลังร้าน',
  encode(extensions.digest('bridge-token-8', 'sha256'), 'hex')) $$, 'the owner adds a bridge');
select public.create_print_bridge('00000000-0000-0000-0000-0000000008b1', 'สาขาสอง',
  encode(extensions.digest('bridge-token-8b', 'sha256'), 'hex'));
select pg_temp.place('00000000-0000-0000-0000-000000000802');
select is(pg_temp.jobs('kitchen'), 1::bigint, 'one ticket: only the hot kitchen prints, the bar is screen-only');
select is((select payload -> 'items' -> 0 ->> 'name' from public.print_jobs where order_id = '00000000-0000-0000-0000-000000000802'),
  'ผัดกะเพรา', 'the ticket lists the hot kitchen''s dishes');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-00000000008c');
select is((select count(*) from public.print_jobs), 0::bigint, 'a cashier does not read the print queue (it holds receipts and day reports)');
select ok(public.branch_prints_tickets('00000000-0000-0000-0000-0000000008b0'), 'the POS learns a bridge prints its tickets');
select is(public.branch_receipt_printer('00000000-0000-0000-0000-0000000008b0'), null, 'no receipt printer set: receipts print on the device');
select throws_ok($$ select public.print_document('00000000-0000-0000-0000-0000000008ff', 'x') $$, 'PT404', null,
  'documents belong to a bill the cashier can settle');
select throws_ok($$ insert into public.print_jobs (tenant_id, branch_id, kind, target, payload)
  values ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'test', '{}', '{}') $$,
  '42501', null, 'but nobody queues jobs directly');
select pg_temp.logout();

-- The bridge: anon + token.
select id as job into temp job from public.print_jobs where order_id = '00000000-0000-0000-0000-000000000802';
grant select on job to anon;
set local role anon;
select throws_ok($$ select public.bridge_claim_jobs('wrong-token') $$, 'PT403', null, 'a wrong token gets nothing');
select is(jsonb_array_length(public.bridge_claim_jobs('bridge-token-8b')), 0, 'another branch''s bridge sees none of these jobs');
select is(jsonb_array_length(public.bridge_claim_jobs('bridge-token-8')), 1, 'the branch''s bridge claims the ticket');
select is(jsonb_array_length(public.bridge_claim_jobs('bridge-token-8')), 0, 'a claimed job is not handed out twice');
select lives_ok($$ select public.bridge_finish_job('bridge-token-8',
  (select job from job), true) $$, 'the bridge reports it printed');
reset role;
select is((select status::text from public.print_jobs where order_id = '00000000-0000-0000-0000-000000000802'), 'done', 'and the job is done');

select * from finish();
rollback;
