-- pgTAP: backup printers, staff print alerts, reprint / other printer / dealt with.
begin;
create extension if not exists pgtap with schema extensions;
select plan(67);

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
  ('00000000-0000-0000-0000-00000000490a', 'owner49@shop.test'),
  ('00000000-0000-0000-0000-00000000490c', 'cashier49@shop.test'),
  ('00000000-0000-0000-0000-00000000490d', 'waiter49@shop.test'),
  ('00000000-0000-0000-0000-00000000490e', 'kitchen49@shop.test'),
  ('00000000-0000-0000-0000-00000000490f', 'other49@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000049f0', 'ร้านทดสอบ', 'shop-49', 'growth', '00000000-0000-0000-0000-00000000490a'),
  ('00000000-0000-0000-0000-0000000049f9', 'ร้านอื่น', 'shop-49x', 'growth', '00000000-0000-0000-0000-00000000490f');
insert into public.branches (id, tenant_id, name, code, receipt_printer) values
  ('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049f0', 'สาขาหลัก', 'A49', '{"host":"192.168.1.60","port":9100,"width":80}'),
  ('00000000-0000-0000-0000-0000000049b1', '00000000-0000-0000-0000-0000000049f0', 'สาขาสอง', 'B49', null);
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-00000000490c', 'cashier', '00000000-0000-0000-0000-0000000049b0'),
  ('00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-00000000490d', 'waiter', '00000000-0000-0000-0000-0000000049b0'),
  ('00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-00000000490e', 'kitchen', '00000000-0000-0000-0000-0000000049b0');
insert into public.kitchen_stations (id, tenant_id, branch_id, key, name, output, printer) values
  ('00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'hot', 'ครัวร้อน', 'printer', '{"host":"192.168.1.50","port":9100,"width":80}'),
  ('00000000-0000-0000-0000-0000000049d2', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'bar', 'บาร์', 'printer', '{"host":"192.168.1.51","port":9100,"width":80}'),
  ('00000000-0000-0000-0000-0000000049d3', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'slim', 'ของหวาน', 'printer', '{"host":"192.168.1.52","port":9100,"width":58}'),
  ('00000000-0000-0000-0000-0000000049d4', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'twin', 'ครัวเดียวกัน', 'printer', '{"host":"192.168.1.50","port":9100,"width":80}'),
  ('00000000-0000-0000-0000-0000000049d5', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'eyes', 'จอ', 'screen', null),
  ('00000000-0000-0000-0000-0000000049d9', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b1', 'hot', 'ครัวสาขาสอง', 'printer', '{"host":"192.168.1.70","port":9100,"width":80}');
insert into public.menu_items (id, tenant_id, name, price, station_key) values
  ('00000000-0000-0000-0000-0000000049e1', '00000000-0000-0000-0000-0000000049f0', 'ผัดกะเพรา', 60, 'hot');
insert into public.print_bridges (id, tenant_id, branch_id, name, token_hash) values
  ('00000000-0000-0000-0000-000000004901', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'หลังร้าน', encode(extensions.digest('bridge-49-one', 'sha256'), 'hex')),
  ('00000000-0000-0000-0000-000000004902', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'หน้าร้าน', encode(extensions.digest('bridge-49-two', 'sha256'), 'hex'));

-- Helpers run as the test's superuser, whoever is signed in.
create function pg_temp.place(p_order uuid) returns void language sql as $$
  select null::void from public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '00000000-0000-0000-0000-0000000049f0',
                                'branch_id', '00000000-0000-0000-0000-0000000049b0', 'channel', 'takeaway'),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000049e1', 'qty', 1, 'unit_price', 1)))));
$$;
create function pg_temp.job(p_order text) returns uuid language sql security definer as $$
  select id from public.print_jobs where order_id = p_order::uuid $$;
create function pg_temp.j(p_job uuid) returns public.print_jobs language sql security definer as $$
  select * from public.print_jobs where id = p_job $$;
create function pg_temp.later(p_job uuid, p_secs int) returns void language sql security definer as $$
  update public.print_jobs set created_at = created_at - make_interval(secs => p_secs), queued_at = queued_at - make_interval(secs => p_secs),
         claimed_at = claimed_at - make_interval(secs => p_secs), auto_moved_at = auto_moved_at - make_interval(secs => p_secs) where id = p_job $$;
-- One try that the bridge reports failed.
create function pg_temp.fail(p_job uuid, p_token text default 'bridge-49-one') returns void language plpgsql security definer as $$
begin
  perform public.bridge_claim_jobs(p_token);
  perform public.bridge_finish_job(p_token, p_job, false, 'ECONNREFUSED 192.168.1.50:9100');
end $$;
create function pg_temp.claimed(p_token text, p_job uuid) returns jsonb language sql security definer as $$
  select x from jsonb_array_elements(public.bridge_claim_jobs(p_token)) x where x ->> 'id' = p_job::text $$;
create function pg_temp.alert(p_job uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.print_alerts('00000000-0000-0000-0000-0000000049b0') -> 'items') x where x ->> 'id' = p_job::text $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Setting a backup ------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000490c');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d2') $$,
  'PT403', null, 'a cashier cannot set a backup');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-00000000490a');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d1') $$,
  'P0001', null, 'a printer is not its own backup');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d4') $$,
  'P0001', null, 'nor is another station on the same device');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d9') $$,
  'P0001', null, 'nor another branch''s printer');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d5') $$,
  'P0001', null, 'nor a station without a printer');
select throws_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', 'receipt', '00000000-0000-0000-0000-0000000049d3') $$,
  'P0001', null, 'receipts need paper as wide');
select throws_ok($$ update public.kitchen_stations set backup_station_id = '00000000-0000-0000-0000-0000000049d9' where id = '00000000-0000-0000-0000-0000000049d1' $$,
  '23503', null, 'a direct write cannot cross branches either');
select throws_ok($$ update public.kitchen_stations set backup_station_id = id where id = '00000000-0000-0000-0000-0000000049d1' $$,
  '23514', null, 'nor point at itself');
select lives_ok($$ select public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d1', '00000000-0000-0000-0000-0000000049d2'),
                          public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-0000000049d2', '00000000-0000-0000-0000-0000000049d1'),
                          public.set_printer_backup('00000000-0000-0000-0000-0000000049b0', 'receipt', '00000000-0000-0000-0000-0000000049d2') $$,
  'two printers may back each other up, and one may back up receipts');
select is((select jsonb_object_agg(s ->> 'key', s -> 'backup') from jsonb_array_elements(public.branch_printing('00000000-0000-0000-0000-0000000049b0') -> 'stations') s
            where s ->> 'key' in ('hot', 'slim')),
  '{"hot":"00000000-0000-0000-0000-0000000049d2","slim":null}', 'the printers page shows the backups');
select is(public.branch_printing('00000000-0000-0000-0000-0000000049b0') ->> 'receiptBackup', '00000000-0000-0000-0000-0000000049d2', 'and the receipt printer''s');

-- Moving to the backup --------------------------------------------------------------------------------
select pg_temp.place('00000000-0000-0000-0000-000000049001');
select pg_temp.job('00000000-0000-0000-0000-000000049001') as j1 \gset
select is((pg_temp.j(:'j1')).target ->> 'key', '00000000-0000-0000-0000-0000000049d1', 'a ticket knows which printer it is for');
select pg_temp.fail(:'j1');
select is((pg_temp.j(:'j1')).status::text || (pg_temp.j(:'j1')).attempts, 'queued1', 'one failure: tried again on its own printer');
select is((pg_temp.j(:'j1')).moved_from, null, 'and not moved yet');
select pg_temp.later(:'j1', 6);
select pg_temp.fail(:'j1');
select pg_temp.later(:'j1', 11);
select pg_temp.fail(:'j1');
select is((pg_temp.j(:'j1')).target ->> 'name', 'บาร์', 'the third failure (17 s) moves it to the backup');
select is((pg_temp.j(:'j1')).moved_from ->> 'name', 'ครัวร้อน', 'and keeps whose slip it is');
select is(pg_temp.alert(:'j1') ->> 'state', 'moved', 'the branch is told its slip comes out elsewhere');
select is(pg_temp.claimed('bridge-49-two', :'j1') #>> '{payload,station}', 'สำรองจาก: ครัวร้อน', 'another bridge gets it at once, marked, in a field every bridge prints');
select is((pg_temp.j(:'j1')).payload ->> 'station', 'ครัวร้อน', 'the stored slip is unchanged');
select public.bridge_finish_job('bridge-49-two', :'j1', false, 'x') from (select set_config('role', 'anon', true)) r;
select set_config('role', 'authenticated', true);
select pg_temp.later(:'j1', 40);
select pg_temp.fail(:'j1');
select is((pg_temp.j(:'j1')).target ->> 'name', 'บาร์', 'A backs up B and B backs up A: a slip still moves only once');
select is(pg_temp.alert(:'j1') ->> 'state', 'stuck', 'when the backup fails too, staff are alerted');
select is(pg_temp.alert(:'j1') ->> 'movedTo', 'บาร์', 'with both printers named');

-- The clock: a slip that waited 25 s behind others moves at its first failure.
select pg_temp.place('00000000-0000-0000-0000-000000049002');
select pg_temp.job('00000000-0000-0000-0000-000000049002') as j2 \gset
select pg_temp.later(:'j2', 26);
select pg_temp.fail(:'j2');
select is((pg_temp.j(:'j2')).target ->> 'name', 'บาร์', 'one failure after 25 s is enough');

-- No bridge working: nothing moves, the alert still appears.
select pg_temp.place('00000000-0000-0000-0000-000000049003');
select pg_temp.job('00000000-0000-0000-0000-000000049003') as j3 \gset
select is(pg_temp.alert(:'j3'), null, 'no alert for a slip just queued');
select pg_temp.later(:'j3', 31);
select is(pg_temp.alert(:'j3') ->> 'state', 'stuck', 'no bridge collects it: alert after 30 s, worked out when read');
select pg_temp.logout();
update public.print_bridges set last_seen_at = now() - interval '5 minutes' where branch_id = '00000000-0000-0000-0000-0000000049b0';
select pg_temp.login('00000000-0000-0000-0000-00000000490e');
select is(public.print_alerts('00000000-0000-0000-0000-0000000049b0') -> 'bridgeOnline', 'false', 'and it says the bridge is off');
select is((pg_temp.j(:'j3')).moved_from, null, 'an untried slip stays with its own printer');

-- Claims, leases and double printing.
select ok(pg_temp.claimed('bridge-49-one', :'j3') is not null, 'bridge one takes the slip');
select pg_temp.later(:'j3', 60);
select is(pg_temp.claimed('bridge-49-two', :'j3'), null, 'while its lease runs no other bridge gets it');
select is(pg_temp.alert(:'j3') ->> 'state', 'stuck', 'but staff already know');
select pg_temp.later(:'j3', 61);
select is(pg_temp.claimed('bridge-49-two', :'j3') #>> '{payload,station}', 'ครัวร้อน (อาจซ้ำ)', 'after it, the next copy says it may be a repeat');
select pg_temp.logout();
select public.bridge_finish_job('bridge-49-one', :'j3', false, 'late');
select is((pg_temp.j(:'j3')).status::text, 'printing', 'a late answer from the first bridge changes nothing');
select public.bridge_finish_job('bridge-49-two', :'j3', true);
select is((pg_temp.j(:'j3')).status::text, 'done', 'the bridge holding it finishes it');

-- Who sees what ---------------------------------------------------------------------------------------
insert into public.table_sessions (id, tenant_id, branch_id, label) values
  ('00000000-0000-0000-0000-000000049501', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'T7');
insert into public.bills (id, tenant_id, branch_id, session_id, status, total, opened_at, closed_at) values
  ('00000000-0000-0000-0000-000000049601', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-000000049501', 'open', 987, now(), null),
  ('00000000-0000-0000-0000-000000049602', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', '00000000-0000-0000-0000-000000049501', 'voided', 987, now() - interval '3 days', now() - interval '3 days');
insert into public.print_jobs (id, tenant_id, branch_id, kind, target, payload, status, attempts, bill_id, created_at, queued_at) values
  ('00000000-0000-0000-0000-000000049701', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'receipt', '{"host":"192.168.1.60","port":9100,"width":80,"name":"ใบเสร็จ"}', '{"text":"รวม 987.00"}', 'failed', 8, '00000000-0000-0000-0000-000000049601', now() - interval '3 minutes', now() - interval '3 minutes'),
  ('00000000-0000-0000-0000-000000049702', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'receipt', '{"host":"192.168.1.60","port":9100,"width":80,"name":"ใบเสร็จ"}', '{"text":"รวม 987.00"}', 'failed', 8, '00000000-0000-0000-0000-000000049602', now() - interval '3 minutes', now() - interval '3 minutes'),
  ('00000000-0000-0000-0000-000000049703', '00000000-0000-0000-0000-0000000049f0', '00000000-0000-0000-0000-0000000049b0', 'z_report', '{"host":"192.168.1.60","port":9100,"width":80,"name":"ใบสรุปปิดรอบ"}', '{"text":"ยอดขาย 987.00"}', 'queued', 0, null, now() - interval '3 minutes', now() - interval '3 minutes');

select pg_temp.login('00000000-0000-0000-0000-00000000490c');
select is((select count(*) from public.print_jobs), 0::bigint, 'staff still cannot read print jobs');
select is(pg_temp.alert('00000000-0000-0000-0000-000000049701') ->> 'where', 'โต๊ะ T7', 'a cashier is told which table''s receipt failed');
select is(pg_temp.alert('00000000-0000-0000-0000-000000049702'), null, 'but not about a bill from days ago');
select is(pg_temp.alert('00000000-0000-0000-0000-000000049703'), null, 'nor a day-close report');
select ok(pg_temp.alert(:'j1') is not null, 'a cashier takes orders, so kitchen tickets too');
-- Without ids and times: their random digits can contain 987.
select ok(regexp_replace(public.print_alerts('00000000-0000-0000-0000-0000000049b0')::text,
    '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d\d-\d\dT[\d:.]+', '', 'g') !~ '987|192\.168|กะเพรา|ECONN|payload', 'no amounts, dishes, addresses or error texts');
select throws_ok($$ select public.reprint_print_job('00000000-0000-0000-0000-000000049702') $$, 'PT404', null, 'nor can they print an old receipt');
select throws_ok($$ select public.reprint_print_job('00000000-0000-0000-0000-000000049703') $$, 'PT404', null, 'or a day-close report');
select throws_ok($$ select public.reroute_print_job('00000000-0000-0000-0000-000000049701', '00000000-0000-0000-0000-0000000049d3') $$, 'P0001', null, 'a receipt does not go to narrower paper');
select throws_ok($$ select public.reroute_print_job('00000000-0000-0000-0000-000000049701', '00000000-0000-0000-0000-0000000049d9') $$, 'PT404', null, 'or to another branch');
select lives_ok($$ select public.reroute_print_job('00000000-0000-0000-0000-000000049701', '00000000-0000-0000-0000-0000000049d2') $$, 'the cashier sends it to the bar''s printer');
select is(pg_temp.alert('00000000-0000-0000-0000-000000049701'), null, 'and the alert clears');
select is(pg_temp.claimed('bridge-49-one', '00000000-0000-0000-0000-000000049701') #>> '{payload,text}', E'สำรองจาก: ใบเสร็จ\nรวม 987.00', 'the receipt says where it came from');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000490d');
select is((select count(*) from jsonb_array_elements(public.print_alerts('00000000-0000-0000-0000-0000000049b0') -> 'items') x where x ->> 'kind' = 'receipt'), 0::bigint, 'a waiter sees no receipts');
select throws_ok($$ select public.acknowledge_print_jobs(array['00000000-0000-0000-0000-000000049701']::uuid[]) $$, 'PT404', null, 'and cannot dismiss one');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-00000000490f');
select is(public.print_alerts('00000000-0000-0000-0000-0000000049b0'), '{"items": [], "printers": [], "bridgeOnline": true}', 'another shop sees nothing');
select throws_ok(format('select public.reprint_print_job(%L)', :'j1'), 'PT404', null, 'and touches nothing');
select pg_temp.logout();
select ok(not has_function_privilege('anon', 'public.print_alerts(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.reprint_print_job(uuid, boolean)', 'execute'), 'signed-out visitors cannot call these');

-- Reprint and dealt with ------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000490e');
select lives_ok(format('select public.reprint_print_job(%L)', :'j1'), 'the kitchen prints a stuck slip again');
select is((pg_temp.j(:'j1')).status::text || (pg_temp.j(:'j1')).attempts || (pg_temp.j(:'j1')).may_repeat, 'queued0false',
  'fresh tries; reported failures left no copy, so it is not marked a repeat');
select is(pg_temp.alert(:'j1'), null, 'the alert clears while it is tried');
select ok(pg_temp.claimed('bridge-49-one', :'j1') is not null, 'a bridge takes it');
select throws_ok(format('select public.reprint_print_job(%L)', :'j1'), 'PT409', null, 'printing right now: a second copy is refused');
select throws_ok(format('select public.reprint_print_job(%L)', :'j3'), 'PT409', null, 'as is a slip that has come out');
select throws_ok(format('select public.reprint_print_job(%L, true)', :'j3'), 'PT409', null, 'also when asking for one more copy, which is the manager''s');

select is(public.acknowledge_print_jobs(array[:'j2']::uuid[]), 1, 'the kitchen says a slip is dealt with');
select is(public.acknowledge_print_jobs(array[:'j2']::uuid[]), 0, 'twice is the same as once');
select is((pg_temp.j(:'j2')).acknowledged_by, '00000000-0000-0000-0000-00000000490e'::uuid, 'who did it is kept');
select pg_temp.later(:'j2', 60);
select is(pg_temp.claimed('bridge-49-one', :'j2'), null, 'and it never prints later by surprise');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000490a');
select is(public.reprint_print_job(:'j3', true), :'j3'::uuid, 'a manager prints a finished slip once more');
select is(pg_temp.claimed('bridge-49-one', :'j3') #>> '{payload,station}', 'ครัวร้อน (อาจซ้ำ)', 'marked as a repeat');
select is((select x ->> 'movedFrom' from jsonb_array_elements(public.branch_printing('00000000-0000-0000-0000-0000000049b0') -> 'jobs') x where x ->> 'id' = :'j2'),
  'ครัวร้อน', 'the managers'' list shows moved jobs');
select pg_temp.logout();

-- A day-close report never leaves for a backup, however often it fails.
update public.print_jobs set status = 'printing', attempts = 3, claimed_at = now(), claimed_by = null where id = '00000000-0000-0000-0000-000000049703';
select public.bridge_finish_job('bridge-49-one', '00000000-0000-0000-0000-000000049703', false, 'x');
select is((pg_temp.j('00000000-0000-0000-0000-000000049703')).moved_from, null, 'a day-close report stays on the receipt printer');

-- Removing the backup station just removes the link.
delete from public.kitchen_stations where id = '00000000-0000-0000-0000-0000000049d2';
select is((select receipt_backup_station_id from public.branches where id = '00000000-0000-0000-0000-0000000049b0'), null, 'deleting a station clears it as a backup');

select * from finish();
rollback;
