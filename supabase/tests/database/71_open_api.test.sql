-- pgTAP: API keys and webhooks to other systems.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('71000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;

insert into auth.users (id, email, aud, role) values
  (pg_temp.k('01'), 'owner71@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('02'), 'brand71@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('03'), 'other71@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 71', 'shop-71', 'growth', pg_temp.k('01'), 'active'),
  (pg_temp.k('a2'), 'ร้านอื่น 71', 'shop-71b', 'growth', pg_temp.k('03'), 'active');
insert into public.branches (id, tenant_id, name, code) values
  (pg_temp.k('b1'), pg_temp.k('a1'), 'หนึ่ง', 'ONE'), (pg_temp.k('b2'), pg_temp.k('a1'), 'สอง', 'TWO'), (pg_temp.k('b9'), pg_temp.k('a2'), 'อื่น', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('02'), 'brand_manager', 'permanent');
insert into public.menu_items (id, tenant_id, name, price) values (pg_temp.k('d1'), pg_temp.k('a1'), 'กะเพรา', 60), (pg_temp.k('d9'), pg_temp.k('a2'), 'ของร้านอื่น', 60);
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at) values
  (pg_temp.k('c1'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 10, '2026-12-10 12:00+07'),
  (pg_temp.k('c2'), pg_temp.k('a1'), pg_temp.k('b2'), 'paid', 20, '2026-12-10 12:00+07'),
  (pg_temp.k('c3'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 30, '2026-12-10 13:00+07'),
  (pg_temp.k('c4'), pg_temp.k('a1'), pg_temp.k('b1'), 'open', 40, null),
  (pg_temp.k('c9'), pg_temp.k('a2'), pg_temp.k('b9'), 'paid', 90, '2026-12-10 12:00+07');
insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount) values (pg_temp.k('a1'), pg_temp.k('c1'), 'กะเพรา', 1, 10, 10);
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, reference) values
  (pg_temp.k('e1'), pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('c1'), 'transfer', 10, 'confirmed', 'slip-of-a-customer');

-- Keys: the owner's alone.
select pg_temp.login(pg_temp.k('02'));
select throws_ok(format('select public.create_api_key(%L, null, %L, %L, %L)', pg_temp.k('a1'), 'x', pg_temp.h('x'), 'tail'), 'PT403', null, 'a brand manager can''t make a key');
select throws_ok(format('select public.connections(%L)', pg_temp.k('a1')), 'PT403', null, 'nor see them');
reset role;
select pg_temp.login(pg_temp.k('03'));
select throws_ok(format('select public.create_api_key(%L, null, %L, %L, %L)', pg_temp.k('a1'), 'x', pg_temp.h('x'), 'tail'), 'PT403', null, 'nor another shop''s owner');
reset role;
select pg_temp.login(pg_temp.k('01'));
select throws_ok(format('select public.create_api_key(%L, %L, %L, %L, %L)', pg_temp.k('a1'), pg_temp.k('b9'), 'x', pg_temp.h('x'), 'tail'), 'PT404', null, 'not for another shop''s branch');
select lives_ok(format('select public.create_api_key(%L, null, %L, %L, %L)', pg_temp.k('a1'), 'ทั้งร้าน', pg_temp.h('all'), 'aaaa'), 'a key for the shop');
select lives_ok(format('select public.create_api_key(%L, %L, %L, %L, %L)', pg_temp.k('a1'), pg_temp.k('b1'), 'สาขาหนึ่ง', pg_temp.h('one'), 'bbbb'), 'a key for one branch');
select ok(public.connections(pg_temp.k('a1'))::text !~ pg_temp.h('all'), 'the page never gets a key''s hash');
select throws_ok('select * from public.api_keys', '42501', null, 'nor can the table be read');
select throws_ok(format('select public.api_shop(%L)', pg_temp.h('all')), '42501', null, 'signed-in people can''t use the key functions');
reset role;

-- Reading.
select throws_ok($$ select public.api_shop('nope') $$, 'PT401', null, 'an unknown key');
select is(jsonb_array_length(public.api_shop(pg_temp.h('all')) -> 'branches'), 2, 'the shop''s branches');
select is(jsonb_array_length(public.api_shop(pg_temp.h('one')) -> 'branches'), 1, 'one branch for the branch key');
select is(jsonb_array_length(public.api_menu(pg_temp.h('all'))), 1, 'only its own menu');
create function pg_temp.bills(h text, branch uuid default null, aft jsonb default null, lim int default 50) returns jsonb language sql as
  $$ select public.api_bills(pg_temp.h(h), branch, '2026-12-10', null, (aft ->> 'at')::timestamptz, (aft ->> 'id')::uuid, lim) $$;
select is(jsonb_array_length(pg_temp.bills('all') -> 'bills'), 3, 'closed bills of its own branches');
select is(jsonb_array_length(pg_temp.bills('one') -> 'bills'), 2, 'the branch key sees its branch');
select throws_ok($$ select pg_temp.bills('one', pg_temp.k('b2')) $$, 'PT403', null, 'and not another');
select throws_ok($$ select pg_temp.bills('all', pg_temp.k('b9')) $$, 'PT404', null, 'nor another shop''s');
select is(pg_temp.bills('all', null, null, 2) -> 'bills' -> 1 ->> 'id', pg_temp.k('c2')::text, 'a page of two');
select is(pg_temp.bills('all', null, pg_temp.bills('all', null, null, 2) -> 'next', 2) -> 'bills' -> 0 ->> 'id', pg_temp.k('c3')::text, 'goes on after bills closed at the same moment');
select is(pg_temp.bills('all') -> 'next', 'null'::jsonb, 'the last page says so');
select ok(pg_temp.bills('all')::text !~ 'slip-of-a-customer', 'payment references stay in the shop');
select is(pg_temp.bills('all') -> 'bills' -> 0 -> 'lines' -> 0 ->> 'name', 'กะเพรา', 'with its lines');

select pg_temp.login(pg_temp.k('01'));
select public.revoke_api_key((select (public.connections(pg_temp.k('a1')) -> 'keys' -> 0 ->> 'id')::uuid));
reset role;
select is((select count(*)::int from public.api_keys where tenant_id = pg_temp.k('a1') and revoked_at is not null), 1, 'a key is revoked');
select throws_ok(format('select public.api_shop(%L)', (select token_hash from public.api_keys where tenant_id = pg_temp.k('a1') and revoked_at is not null)), 'PT401', null, 'and stops working at once');

-- Webhooks.
select pg_temp.login(pg_temp.k('02'));
select throws_ok(format('select public.create_webhook(%L, null, %L, %L, %L)', pg_temp.k('a1'), 'https://x.test/hook', '{bill.paid}', repeat('s', 40)), 'PT403', null, 'the owner''s alone too');
reset role;
select pg_temp.login(pg_temp.k('01'));
select public.create_webhook(pg_temp.k('a1'), null, 'https://x.test/all', '{bill.paid,bill.voided,day.closed}', repeat('s', 40));
select public.create_webhook(pg_temp.k('a1'), pg_temp.k('b2'), 'https://x.test/two', '{bill.paid}', repeat('t', 40));
select ok(public.connections(pg_temp.k('a1'))::text !~ repeat('s', 40), 'the signing secret is never shown again');
reset role;
update public.bills set status = 'paid', closed_at = now() where id = pg_temp.k('c4');
select is((select count(*)::int from public.webhook_deliveries where tenant_id = pg_temp.k('a1')), 1, 'a paid bill is told to those who listen to its branch');
update public.bills set status = 'voided', voided_at = now(), void_reason = 'x' where id = pg_temp.k('c4');
select is((select string_agg(event, ',' order by created_at) from public.webhook_deliveries where tenant_id = pg_temp.k('a1')), 'bill.paid,bill.voided', 'and its cancelling');
update public.webhook_deliveries set next_at = now() + interval '1 day' where tenant_id <> pg_temp.k('a1');
create temp table taken as select public.take_webhooks(50) as t;
select is((select jsonb_array_length(t) from taken), 2, 'both are taken');
select is((select t -> 0 ->> 'secret' from taken), repeat('s', 40), 'with the secret to sign them');
select is((select t -> 0 -> 'data' ->> 'id' from taken), pg_temp.k('c4')::text, 'and the bill');
select is(public.take_webhooks(50), '[]'::jsonb, 'nobody else gets them meanwhile');
select public.finish_webhooks((select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'status', case when x ->> 'event' = 'bill.paid' then 200 else 500 end, 'error', 'http_500')) from taken, jsonb_array_elements(t) x));
select is((select status from public.webhook_deliveries where tenant_id = pg_temp.k('a1') and event = 'bill.paid'), 'sent', 'a 200 is done');
select ok((select status = 'queued' and next_at > now() + interval '50 seconds' from public.webhook_deliveries where tenant_id = pg_temp.k('a1') and event = 'bill.voided'), 'a 500 waits a minute');
update public.webhook_deliveries set status = 'sending', attempts = 6 where tenant_id = pg_temp.k('a1') and event = 'bill.voided';
select public.finish_webhooks((select jsonb_build_array(jsonb_build_object('id', id, 'status', null, 'error', 'timeout')) from public.webhook_deliveries where tenant_id = pg_temp.k('a1') and event = 'bill.voided'));
select is((select status from public.webhook_deliveries where tenant_id = pg_temp.k('a1') and event = 'bill.voided'), 'failed', 'after the sixth it gives up');
select is((select count(*)::int from public.notifications where tenant_id = pg_temp.k('a1') and kind = 'webhook_failed'), 1, 'and tells the owner');
select pg_temp.login(pg_temp.k('01'));
select public.resend_webhook((select (d ->> 'id')::uuid from jsonb_array_elements(public.connections(pg_temp.k('a1')) -> 'webhooks' -> 0 -> 'deliveries') d where d ->> 'status' = 'failed'));
reset role;
select is((select status from public.webhook_deliveries where tenant_id = pg_temp.k('a1') and event = 'bill.voided'), 'queued', 'who can send it again');
create temp table secrets as select secret_id from public.webhook_endpoints where tenant_id = pg_temp.k('a1');
select pg_temp.login(pg_temp.k('03'));
select throws_ok(format('select public.delete_webhook(%L)', (pg_temp.k('00'))), 'PT403', null, 'an address that isn''t there says nothing');
reset role;
select throws_ok(format('insert into public.webhook_endpoints (tenant_id, url, events, secret_id) values (%L, %L, %L, gen_random_uuid())', pg_temp.k('a1'), 'https://x.test/hook', '{customer.created}'), '23514', null, 'unknown events are refused');
delete from public.webhook_endpoints where tenant_id = pg_temp.k('a1');
select is((select count(*)::int from vault.secrets where id in (select secret_id from secrets)), 0, 'the secret goes with the address');
select is((select count(*)::int from public.webhook_deliveries where tenant_id = pg_temp.k('a1')), 0, 'and its messages');
insert into public.api_keys (tenant_id, name, token_hash, tail) select pg_temp.k('a1'), 'k', pg_temp.h('n' || n), 'cccc' from generate_series(1, 9) n;
select pg_temp.login(pg_temp.k('01'));
select throws_ok(format('select public.create_api_key(%L, null, %L, %L, %L)', pg_temp.k('a1'), 'x', pg_temp.h('x'), 'tail'), 'P0001', null, 'ten live keys at most');
reset role;
select * from finish();
rollback;
