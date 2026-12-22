-- pgTAP: the setup team fills in payout details, the owner opens the shop,
-- and from then on only the owner changes payout details, with a
-- notification every time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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
  ('00000000-0000-0000-0000-00000000007a', 'setup7@platform.test'),
  ('00000000-0000-0000-0000-00000000007b', 'owner7@shop.test'),
  ('00000000-0000-0000-0000-00000000007c', 'manager7@shop.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-00000000007a', 'setup');

-- A shop set up through the normal flow: created, owner accepts with consent.
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000007a');
insert into ids select 'tenant', (r ->> 'tenantId')::uuid from (select public.create_tenant('ร้านเจ็ด', 'shop-seven', 'starter', 'owner7@shop.test', 'made_to_order') r) x;
select pg_temp.logout();
insert into ids select 'branch', id from public.branches where tenant_id = (select v from ids where k = 'tenant');
insert into ids select 'token', token from public.tenant_invitations where email = 'owner7@shop.test';
select pg_temp.login('00000000-0000-0000-0000-00000000007b');
select public.accept_invitation((select v from ids where k = 'token'), true);
select pg_temp.logout();
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
select (select v from ids where k = 'tenant'), '00000000-0000-0000-0000-00000000007c', 'branch_manager', (select v from ids where k = 'branch');

-- Before opening ------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000007a');
select lives_ok(format($$ select public.set_branch_payout(%L, '{"promptPayId":"081-234-5678","bankName":"กสิกรไทย","accountNumber":"1234567890"}') $$,
  (select v from ids where k = 'branch')), 'before opening, the setup team fills in payout details');
select is((select settings #>> '{payment,promptPayId}' from public.branches where id = (select v from ids where k = 'branch')),
  '0812345678', 'the PromptPay id is stored without dashes');
select throws_ok(format($$ select public.set_branch_payout(%L, '{"promptPayId":"12345"}') $$, (select v from ids where k = 'branch')),
  'P0001', null, 'a malformed PromptPay id is refused');
select throws_ok(format('select public.open_shop(%L)', (select v from ids where k = 'tenant')),
  'PT403', null, 'the setup team cannot open the shop');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000007b');
select is((select count(*)::int from public.notifications where kind = 'payout.changed'), 1,
  'the owner was told the payout details changed');
select ok((select body like '%••••5678%' and body not like '%0812345678%' from public.notifications where kind = 'payout.changed'),
  'the notification shows only the last digits');
select throws_like(format('select public.open_shop(%L)', (select v from ids where k = 'tenant')),
  '%มีเมนูที่ตั้งราคาแล้ว%', 'the shop cannot open without a priced menu');
select pg_temp.logout();

insert into public.menu_items (tenant_id, name, price) select v, 'ข้าวผัด', 60 from ids where k = 'tenant';

select pg_temp.login('00000000-0000-0000-0000-00000000007b');
select ok((select (public.open_shop((select v from ids where k = 'tenant')) ->> 'openedAt') is not null), 'the owner opens the shop');
select pg_temp.logout();

-- After opening ---------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000007a');
select throws_ok(format($$ select public.set_branch_payout(%L, '{"promptPayId":"0899999999"}') $$, (select v from ids where k = 'branch')),
  'PT403', null, 'after opening, the setup team cannot change payout details');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000007c');
select throws_ok(format($$ update public.branches set settings = jsonb_set(settings, '{payment,promptPayId}', '"0899999999"') where id = %L $$,
  (select v from ids where k = 'branch')), 'PT403', null, 'nor can the branch manager, even by editing settings directly');
select lives_ok(format($$ update public.branches set settings = jsonb_set(settings, '{billing,serviceChargeRate}', '0.05') where id = %L $$,
  (select v from ids where k = 'branch')), 'the branch manager still edits other settings');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000007b');
select lives_ok(format($$ select public.set_branch_payout(%L, '{"promptPayId":"0899999999"}') $$, (select v from ids where k = 'branch')),
  'the owner changes payout details');
select is((select count(*)::int from public.notifications where kind = 'payout.changed'), 2,
  'and is notified of that change too');
select lives_ok($$ update public.notifications set read_at = now() $$, 'the owner marks notifications read');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000007c');
select is((select count(*)::int from public.notifications), 0, 'others do not see the owner''s notifications');
select throws_ok(format('select public.open_shop(%L)', (select v from ids where k = 'tenant')),
  'PT403', null, 'only the owner opens the shop');
select pg_temp.logout();

select * from finish();
rollback;
