-- pgTAP: owners add, rename and deactivate/reactivate branches within the plan's
-- quota; a new branch copies the first branch's working defaults and can seat
-- guests; branch staff and other shops are refused.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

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

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000002501', 'owner25@shop.test'),
  ('00000000-0000-0000-0000-000000002502', 'manager25@shop.test'),
  ('00000000-0000-0000-0000-000000002503', 'owner25b@shop.test');

-- Shop A on Growth (3 branches), one branch set up like create_tenant + payout/tax/printer.
insert into public.tenants (id, name, slug, plan_key, owner_user_id, business_type) values
  ('10000000-0000-0000-0000-000000002501', 'ร้านยี่สิบห้า', 'shop-25-a', 'growth', '00000000-0000-0000-0000-000000002501', 'other'),
  ('10000000-0000-0000-0000-000000002502', 'ร้านอื่น', 'shop-25-b', 'starter', '00000000-0000-0000-0000-000000002503', 'other');
insert into public.branches (id, tenant_id, name, code, settings, receipt_printer) values
  ('20000000-0000-0000-0000-000000002501', '10000000-0000-0000-0000-000000002501', 'สาขาหลัก', 'MAIN',
   '{"billing":{"vatMode":"exclusive","vatRate":0.07,"serviceChargeRate":0.1},"payTiming":{"dine_in":"after","takeaway":"before"},"qr":{"enabled":false},"payment":{"promptPayId":"0812345678"},"tax":{"branchCode":"00000"}}',
   '{"kind":"network","host":"10.0.0.9"}'),
  ('20000000-0000-0000-0000-000000002502', '10000000-0000-0000-0000-000000002502', 'สาขาเดียว', 'MAIN', '{}', null);
insert into public.kitchen_stations (tenant_id, branch_id, key, name, output, printer) values
  ('10000000-0000-0000-0000-000000002501', '20000000-0000-0000-0000-000000002501', 'kitchen', 'ครัว', 'printer', '{"host":"10.0.0.10"}'),
  ('10000000-0000-0000-0000-000000002501', '20000000-0000-0000-0000-000000002501', 'bar', 'เครื่องดื่ม', 'screen', null);
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002501', 'owner', null),
  ('10000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002502', 'branch_manager', '20000000-0000-0000-0000-000000002501'),
  ('10000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000002503', 'owner', null);

-- ---------------------------------------------------------------------------
-- Owner adds a branch within quota
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000002501');
insert into ids select 'b2', (public.create_branch('10000000-0000-0000-0000-000000002501', '  สาขาสยาม ', null, 'สยามสแควร์') ->> 'id')::uuid;
select is((select code from public.branches where id = (select v from ids where k = 'b2')), 'B02',
  'a code is generated when none is given');
select is((select name from public.branches where id = (select v from ids where k = 'b2')), 'สาขาสยาม',
  'the name is trimmed');
select is((select settings -> 'billing' ->> 'vatMode' from public.branches where id = (select v from ids where k = 'b2')), 'exclusive',
  'billing settings are copied from the first branch');
select is((select settings -> 'qr' ->> 'enabled' from public.branches where id = (select v from ids where k = 'b2')), 'false',
  'QR settings are copied');
select is((select settings -> 'qr' ->> 'confirmFirst' from public.branches where id = (select v from ids where k = 'b2')), 'true',
  'what the first branch never chose starts as for a new shop: staff accept the first sticker order');
select is((select settings -> 'qr' ->> 'confirmFirst' from public.branches where id = '20000000-0000-0000-0000-000000002501'), null,
  'the branch that was there keeps its settings');
select ok((select not (settings ? 'payment') and not (settings ? 'tax') and receipt_printer is null
             from public.branches where id = (select v from ids where k = 'b2')),
  'payout, tax details and the receipt printer are not copied');
select is((select array_agg(key || ':' || output::text order by key) from public.kitchen_stations
            where branch_id = (select v from ids where k = 'b2')),
  array['bar:screen', 'kitchen:screen'], 'kitchen stations are copied, shown on screen');
select is((select count(*)::int from public.kitchen_stations
            where branch_id = (select v from ids where k = 'b2') and printer is not null), 0,
  'station printers are not copied');
select throws_like($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'ซ้ำ', 'main') $$,
  '%MAIN มีอยู่แล้ว%', 'a code already used in the shop is refused');
select throws_like($$ select public.create_branch('10000000-0000-0000-0000-000000002501', '   ') $$,
  '%ต้องใส่ชื่อสาขา%', 'a blank name is refused');
reset role;
-- Older than its copy: in one transaction both would have the same created_at.
update public.branches set created_at = created_at - interval '1 day', settings = jsonb_set(settings, '{qr,confirmFirst}', 'false') where id = '20000000-0000-0000-0000-000000002501';
select pg_temp.login('00000000-0000-0000-0000-000000002501');
insert into ids select 'b3', (public.create_branch('10000000-0000-0000-0000-000000002501', 'สาขาสาม', 'th-3') ->> 'id')::uuid;
select is((select settings -> 'qr' ->> 'confirmFirst' from public.branches where id = (select v from ids where k = 'b3')), 'false',
  'a shop that turned it off passes that on');
select is((select code from public.branches where id = (select v from ids where k = 'b3')), 'TH-3',
  'a given code is stored in capitals');

-- ---------------------------------------------------------------------------
-- Over quota
-- ---------------------------------------------------------------------------
select throws_like($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'สาขาสี่') $$,
  '%ใช้ครบ 3 สาขาตามแพ็กเกจ Growth%', 'a fourth branch is refused on Growth');
select is((public.branch_admin_overview('10000000-0000-0000-0000-000000002501') -> 'quota'),
  '{"used": 3, "limit": 3, "plan": "Growth (เดิม)"}'::jsonb, 'the overview reports the quota');
select is(jsonb_array_length(public.branch_admin_overview('10000000-0000-0000-0000-000000002501') -> 'branches'), 3,
  'the overview lists every branch');

-- ---------------------------------------------------------------------------
-- Rename, deactivate, reactivate
-- ---------------------------------------------------------------------------
select lives_ok(format($$ select public.update_branch(%L, 'สาขาสามย่าน', '') $$, (select v from ids where k = 'b3')),
  'the owner renames a branch');
select is((select name || '|' || coalesce(address, '-') from public.branches where id = (select v from ids where k = 'b3')),
  'สาขาสามย่าน|-', 'the new name is saved and an empty address cleared');
select lives_ok(format($$ select public.set_branch_active(%L, false) $$, (select v from ids where k = 'b3')),
  'the owner deactivates a branch with nothing open');
select lives_ok($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'สาขาสี่') $$,
  'a closed branch frees its place in the quota');
select throws_like(format($$ select public.set_branch_active(%L, true) $$, (select v from ids where k = 'b3')),
  '%ใช้ครบ 3 สาขา%', 'reactivating over quota is refused');

-- ---------------------------------------------------------------------------
-- The new branch works: seat a table there, then it cannot be closed
-- ---------------------------------------------------------------------------
insert into public.dining_tables (tenant_id, branch_id, label)
select '10000000-0000-0000-0000-000000002501', v, 'S1' from ids where k = 'b2';
select lives_ok(format($$ select public.open_table_session(%L, array[(select id from public.dining_tables where branch_id = %L)], 2) $$,
  (select v from ids where k = 'b2'), (select v from ids where k = 'b2')), 'guests can be seated at the new branch');
select throws_like(format($$ select public.set_branch_active(%L, false) $$, (select v from ids where k = 'b2')),
  '%โต๊ะที่เปิดอยู่%', 'a branch with open tables cannot be closed');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Branch staff and other shops are refused
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-000000002502');
select throws_ok($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'แอบเพิ่ม') $$,
  'PT403', null, 'a branch manager cannot add branches');
select throws_ok($$ select public.update_branch('20000000-0000-0000-0000-000000002501', 'แอบแก้') $$,
  'PT403', null, 'nor rename their own branch through the function');
select throws_ok($$ select public.branch_admin_overview('10000000-0000-0000-0000-000000002501') $$,
  'PT403', null, 'nor read the branch admin overview');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-000000002503');
select throws_ok($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'ร้านคนอื่น') $$,
  'PT403', null, 'another shop''s owner cannot add a branch here');
select throws_ok($$ select public.set_branch_active('20000000-0000-0000-0000-000000002501', false) $$,
  'PT404', null, 'nor see or close its branches');

-- ---------------------------------------------------------------------------
-- The last active branch stays open, whatever the path
-- ---------------------------------------------------------------------------
select throws_like($$ select public.set_branch_active('20000000-0000-0000-0000-000000002502', false) $$,
  '%อย่างน้อย 1 สาขา%', 'the last active branch cannot be closed');
select throws_like($$ update public.branches set active = false where id = '20000000-0000-0000-0000-000000002502' $$,
  '%อย่างน้อย 1 สาขา%', 'nor by writing the table directly');
select pg_temp.logout();

select throws_ok($$ select public.create_branch('10000000-0000-0000-0000-000000002501', 'ไม่ล็อกอิน') $$,
  'PT403', null, 'no sign-in, no branch');

select * from finish();
rollback;
