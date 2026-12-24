-- pgTAP: the database tells a branch's print bridges that a slip is waiting (an empty Realtime message),
-- and a bridge learns where to listen only with its own token.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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

-- Messages sent so far to a bridge. Where Realtime is not installed (a bare database), there is nowhere to send them.
create function pg_temp.sent(p_token text) returns bigint language plpgsql security definer as $$
declare n bigint;
begin
  if to_regclass('realtime.messages') is null then return null; end if;
  execute $q$ select count(*) from realtime.messages m join public.print_bridges b on m.topic = 'print:' || b.nudge_channel
               where b.token_hash = encode(extensions.digest($1, 'sha256'), 'hex') and m.payload - 'id' = '{}' and not m.private $q$ into n using p_token;
  return n;
end $$;
create function pg_temp.sent_is(p_token text, p_n bigint, p_name text) returns text language sql as $$
  select case when to_regclass('realtime.messages') is null then skip(p_name, 1) else is(pg_temp.sent(p_token), p_n, p_name) end;
$$;

insert into public.print_bridges (tenant_id, branch_id, name, token_hash) values
  ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'หลังร้าน', encode(extensions.digest('bridge-token-77-first', 'sha256'), 'hex')),
  ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b1', 'สาขาสอง', encode(extensions.digest('bridge-token-77-other', 'sha256'), 'hex'));
insert into public.print_jobs (id, tenant_id, branch_id, kind, target, payload) values
  ('00000000-0000-0000-0000-000000007701', '00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'test', '{"host":"192.168.1.50"}', '{}');
select pg_temp.sent_is('bridge-token-77-first', 1, 'a new slip nudges the branch''s bridge');
select pg_temp.sent_is('bridge-token-77-other', 0, 'but not another branch''s');

set local role anon;
select throws_ok($$ select public.bridge_nudge_channel('wrong-token') $$, 'PT403', null, 'a wrong token does not learn a channel');
select matches(public.bridge_nudge_channel('bridge-token-77-first'), '^print:[0-9a-f-]{36}$', 'a bridge learns its own');
select isnt(public.bridge_nudge_channel('bridge-token-77-first'), public.bridge_nudge_channel('bridge-token-77-other'), 'and each has another');
select is(jsonb_array_length(public.bridge_claim_jobs('bridge-token-77-first')), 1, 'the slip is still handed out by token');
reset role;
select pg_temp.sent_is('bridge-token-77-first', 1, 'handing it out nudges nobody');

update public.print_jobs set status = 'queued', claimed_at = null, claimed_by = null where id = '00000000-0000-0000-0000-000000007701';
select pg_temp.sent_is('bridge-token-77-first', 2, 'printing it again does');

update public.print_bridges set revoked_at = now() where branch_id = '00000000-0000-0000-0000-0000000008b0';
insert into public.print_jobs (tenant_id, branch_id, kind, target, payload)
values ('00000000-0000-0000-0000-0000000008f0', '00000000-0000-0000-0000-0000000008b0', 'test', '{"host":"192.168.1.50"}', '{}');
select pg_temp.sent_is('bridge-token-77-first', 2, 'a removed bridge hears nothing more');
select throws_ok($$ select public.bridge_nudge_channel('bridge-token-77-first') $$, 'PT403', null, 'and can no longer ask');

select * from finish();
rollback;
