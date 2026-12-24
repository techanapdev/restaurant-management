-- pgTAP: counter pickup numbers: who gets one, calling, handing over, the public screen and its link.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

insert into auth.users (id, email) values
  ('63000000-0000-0000-0000-000000000001', 'owner@q63.test'),
  ('63000000-0000-0000-0000-000000000002', 'cashier@q63.test'),
  ('63000000-0000-0000-0000-000000000003', 'kitchen@q63.test'),
  ('63000000-0000-0000-0000-000000000004', 'cashier-b2@q63.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status)
values ('63000000-0000-0000-0000-00000000000a', 'ร้านคิว', 'q63', 'growth', '63000000-0000-0000-0000-000000000001', 'active');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('63000000-0000-0000-0000-0000000000b1', '63000000-0000-0000-0000-00000000000a', 'B1', 'B1', '{"keep": 1}'),
  ('63000000-0000-0000-0000-0000000000b2', '63000000-0000-0000-0000-00000000000a', 'B2', 'B2', '{}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-000000000002', 'cashier', '63000000-0000-0000-0000-0000000000b1'),
  ('63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-000000000003', 'kitchen', '63000000-0000-0000-0000-0000000000b1'),
  ('63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-000000000004', 'cashier', '63000000-0000-0000-0000-0000000000b2');
insert into public.menu_items (id, tenant_id, name, price)
values ('63000000-0000-0000-0000-0000000000e1', '63000000-0000-0000-0000-00000000000a', 'ข้าวผัด', 50);
insert into public.print_bridges (tenant_id, branch_id, name, token_hash)
values ('63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-0000000000b1', 'x', repeat('6', 64));
insert into public.kitchen_stations (tenant_id, branch_id, key, name, output, printer)
values ('63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-0000000000b1', 'q63', 'ครัว', 'printer',
        '{"kind":"escpos-network","host":"192.168.1.9","port":9100,"width":80}');

create function pg_temp.oid(n int) returns uuid language sql as $$ select ('63000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
/** Two dishes, as the POS sends them. */
create function pg_temp.sell(n int, p_channel text default 'takeaway', p_more jsonb default '{}',
                             p_branch uuid default '63000000-0000-0000-0000-0000000000b1') returns boolean language sql as $$
  select inserted from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', pg_temp.oid(n), 'tenant_id', '63000000-0000-0000-0000-00000000000a',
                                'branch_id', p_branch, 'channel', p_channel) || p_more,
    'items', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '63000000-0000-0000-0000-0000000000e1', 'qty', 1))
                from generate_series(1, 2))))) $$;
create function pg_temp.q(n int) returns text language sql as $$
  select number || ' ' || state || ' ' || calls from public.pickup_tickets where order_id = pg_temp.oid(n) $$;
/** Move the order's first `p_count` unfinished dishes on. */
create function pg_temp.dishes(n int, p_to text, p_count int default 2) returns void language sql as $$
  update public.order_items set status = p_to::public.order_item_status
   where id in (select id from public.order_items where order_id = pg_temp.oid(n) and status not in ('voided', 'served', p_to::public.order_item_status)
                 order by id limit p_count) $$;
create temp table link (token uuid);
grant all on link to authenticated, anon;
create function pg_temp.screen(p_key text) returns jsonb language sql as $$ select public.pickup_display((select token from link)) -> p_key $$;
create function pg_temp.numbers() returns jsonb language sql as $$
  select coalesce(jsonb_agg(c ->> 'number' order by c ->> 'number'), '[]') from jsonb_array_elements(pg_temp.screen('called')) c $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Off by default ------------------------------------------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select ok(pg_temp.sell(1), 'a branch that never turned it on sells as before');
select is(pg_temp.q(1), null, 'with no number');
select throws_ok($$ select public.set_branch_pickup('63000000-0000-0000-0000-0000000000b1', true) $$, 'PT403', null, 'a cashier cannot turn it on');
select throws_ok($$ select public.branch_pickup('63000000-0000-0000-0000-0000000000b1') $$, 'PT403', null, 'nor read the screen link');
select pg_temp.login('63000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.set_branch_pickup('63000000-0000-0000-0000-0000000000b1', true) $$, 'PT404', null, 'another branch is not there');
select pg_temp.login('63000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.rotate_pickup_display('63000000-0000-0000-0000-0000000000b1') $$, 'P0001', null, 'no link before it is on');
insert into link select (public.set_branch_pickup('63000000-0000-0000-0000-0000000000b1', true) ->> 'token')::uuid;
select isnt((select token from link), null, 'turning it on gives the screen a link');
reset role;
select is((select settings from public.branches where id = '63000000-0000-0000-0000-0000000000b1'), '{"keep": 1, "pickup": {"enabled": true}}'::jsonb, 'other settings stay');

-- Who gets a number ---------------------------------------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select pg_temp.sell(2), pg_temp.sell(3, 'dine_in'), pg_temp.sell(4, 'delivery');
select is(pg_temp.q(2), '1 preparing 0', 'takeaway gets the first number');
select is(pg_temp.q(3), '2 preparing 0', 'eating in at the counter the next');
select is(pg_temp.q(4), null, 'a delivery order none');
select ok(not pg_temp.sell(2), 'sending the order again');
select is(pg_temp.q(2), '1 preparing 0', 'keeps its number');
select pg_temp.sell(5, 'takeaway', jsonb_build_object('client_created_at', now() - interval '1 hour'));
select is(pg_temp.q(5), null, 'an order uploaded long after it was taken has none');
reset role;
select is((select label from public.table_sessions where id = pg_temp.oid(2)), 'คิว 001 · กลับบ้าน #0002', 'the bill and the floor plan show the number');
select is((select payload ->> 'where' from public.print_jobs where order_id = pg_temp.oid(2)), 'คิว 001 · กลับบ้าน', 'so does the kitchen ticket');
select is((select payload ->> 'where' from public.print_jobs where order_id = pg_temp.oid(1)), 'กลับบ้าน', 'an order without one prints as before');
insert into public.table_sessions (id, tenant_id, branch_id, label)
values ('63000000-0000-0000-0000-0000000000d1', '63000000-0000-0000-0000-00000000000a', '63000000-0000-0000-0000-0000000000b1', 'T1');
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select pg_temp.sell(6, 'dine_in', '{"session_id": "63000000-0000-0000-0000-0000000000d1"}');
select is(pg_temp.q(6), null, 'an order at a table is served there');
reset role;
update public.pickup_tickets set day = day - 1 where order_id = pg_temp.oid(3);
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select pg_temp.sell(7);
select is(pg_temp.q(7), '2 preparing 0', 'yesterday''s numbers do not count today');
reset role;
select is(array[app.queue_text(7), app.queue_text(999), app.queue_text(1000)], array['007', '999', '1000'], 'three digits, more when needed');

-- The kitchen ---------------------------------------------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000003');
select pg_temp.dishes(2, 'preparing'), pg_temp.dishes(2, 'ready', 1);
select is(pg_temp.q(2), '1 preparing 0', 'one dish ready is not an order ready');
select pg_temp.dishes(2, 'ready');
select is(pg_temp.q(2), '1 called 1', 'the last dish calls the number');
select is(public.pickup_action(pg_temp.oid(2), 'call') ->> 'state', 'called', 'tapping call at once');
select is(pg_temp.q(2), '1 called 1', 'is the same call');
reset role;
update public.pickup_tickets set called_at = now() - interval '1 minute' where order_id = pg_temp.oid(2);
select pg_temp.anon();
select is(pg_temp.numbers(), '["001"]'::jsonb, 'the screen shows it');
select is(pg_temp.screen('preparing') ? '002', true, 'and what is being made');
create temp table marks as select pg_temp.screen('called') #>> '{0,call}' as m;
select pg_temp.login('63000000-0000-0000-0000-000000000003');
select public.pickup_action(pg_temp.oid(2), 'call');
select is(pg_temp.q(2), '1 called 2', 'the kitchen calls again');
select pg_temp.anon();
select isnt(pg_temp.screen('called') #>> '{0,call}', (select m from marks), 'which the screen can tell from the first call');
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select is(public.pickup_action(pg_temp.oid(2), 'collect'), jsonb_build_object('orderId', pg_temp.oid(2), 'number', '001', 'state', 'collected'), 'the cashier hands it over');
reset role;
select is((select count(*)::int from public.order_items where order_id = pg_temp.oid(2) and status = 'served'), 2, 'its dishes leave the kitchen screen');
select pg_temp.anon();
select is(pg_temp.numbers(), '[]'::jsonb, 'and its number the customer screen');

-- Paper tickets: nobody marks dishes; the POS calls -------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select public.pickup_action(pg_temp.oid(7), 'call');
select is(pg_temp.q(7), '2 called 1', 'the POS can call before any dish is marked');
select public.pickup_action(pg_temp.oid(7), 'collect'), public.pickup_action(pg_temp.oid(7), 'call');
select is(pg_temp.q(7), '2 called 2', 'closing the wrong one can be undone by calling it');
select pg_temp.login('63000000-0000-0000-0000-000000000003');
select pg_temp.dishes(7, 'preparing'), pg_temp.dishes(7, 'ready');
select is(pg_temp.q(7), '2 called 2', 'the kitchen finishing later does not call twice');
select pg_temp.dishes(7, 'served');
select is(pg_temp.q(7), '2 collected 2', 'serving the last dish closes the number');
select throws_ok($$ select public.pickup_action(pg_temp.oid(7), 'eat') $$, 'P0001', null, 'an unknown action is refused');

-- Cancelled -----------------------------------------------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select pg_temp.sell(8);
select pg_temp.login('63000000-0000-0000-0000-000000000001');
select pg_temp.dishes(8, 'voided');
select is(pg_temp.q(8), '3 cancelled 0', 'cancelling every dish cancels the number');
select throws_ok($$ select public.pickup_action(pg_temp.oid(8), 'call') $$, 'PT409', null, 'which cannot be called');

-- Who may see and change ----------------------------------------------------
select pg_temp.login('63000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.pickup_tickets), 0, 'another branch sees none');
select throws_ok($$ select public.pickup_action(pg_temp.oid(2), 'call') $$, 'PT404', null, 'and calls none');
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select throws_ok($$ update public.pickup_tickets set state = 'called' $$, '42501', null, 'staff cannot write the table directly');
select throws_ok($$ select * from public.pickup_displays $$, '42501', null, 'nor read the links');
select pg_temp.anon();
select throws_ok($$ select * from public.pickup_tickets $$, '42501', null, 'visitors read no table');
select ok(not has_function_privilege('anon', 'public.pickup_action(uuid,text)', 'execute')
      and not has_function_privilege('anon', 'public.branch_pickup(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.set_branch_pickup(uuid,boolean)', 'execute')
      and not has_function_privilege('anon', 'public.rotate_pickup_display(uuid)', 'execute'), 'and call no staff function');
select is((select array_agg(k order by k) from jsonb_object_keys(public.pickup_display((select token from link))) k),
  array['branch', 'called', 'enabled', 'preparing', 'shop'], 'the screen gets names and numbers only');

-- Stale, off, and a new link ------------------------------------------------
reset role;
update public.pickup_tickets set state = 'called', called_at = now() - interval '20 minutes' where order_id = pg_temp.oid(2);
select pg_temp.anon();
select is(pg_temp.numbers(), '[]'::jsonb, 'a call nobody closed leaves the screen');
select pg_temp.login('63000000-0000-0000-0000-000000000001');
create temp table old as select token from link;
grant select on old to anon;
update link set token = (public.rotate_pickup_display('63000000-0000-0000-0000-0000000000b1') ->> 'token')::uuid;
select public.set_branch_pickup('63000000-0000-0000-0000-0000000000b1', false);
select pg_temp.anon();
select throws_ok($$ select public.pickup_display((select token from old)) $$, 'PT404', null, 'the old link stops working');
select is(pg_temp.screen('enabled'), 'false'::jsonb, 'turned off: the screen says so');
select pg_temp.login('63000000-0000-0000-0000-000000000002');
select pg_temp.sell(9);
select is(pg_temp.q(9), null, 'and new orders get no number');
reset role;
update public.tenants set status = 'suspended' where id = '63000000-0000-0000-0000-00000000000a';
select pg_temp.anon();
select throws_ok($$ select pg_temp.screen('called') $$, 'PT404', null, 'a suspended shop has no screen');

select * from finish();
rollback;
