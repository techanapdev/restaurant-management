-- pgTAP: (A) the shared rate-limit counter, callable only by the server;
-- (B) staff moves and dated loans between branches: ask, approve/reject by the
-- receiving branch, cancel by the asker, and access that follows the loan dates.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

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

-- =============================================================================
-- A. Rate limits
-- =============================================================================
select ok(not has_function_privilege('anon', 'public.rate_limit_hit(text,text,int,int)', 'execute')
       and not has_function_privilege('authenticated', 'public.rate_limit_hit(text,text,int,int)', 'execute')
       and has_function_privilege('service_role', 'public.rate_limit_hit(text,text,int,int)', 'execute'),
  'only the server (service_role) can count hits');

-- An old window from another minute: cleaned up by the next call.
insert into app.rate_limit_hits (bucket, key_hash, window_start, hits)
values ('test_bucket', 'old', now() - interval '10 minutes', 99);

set local role service_role;
select is(array(select public.rate_limit_hit('test_bucket', '203.0.113.7', 3) from generate_series(1, 3)),
  array[0, 0, 0], 'hits up to the limit are allowed');
select cmp_ok(public.rate_limit_hit('test_bucket', '203.0.113.7', 3), '>', 0, 'the next hit is refused with a wait');
select cmp_ok(public.rate_limit_hit('test_bucket', '203.0.113.7', 3), '<=', 60, 'and the wait is within the window');
select is(public.rate_limit_hit('test_bucket', '198.51.100.9', 3), 0, 'another key has its own counter');
select is(public.rate_limit_hit('other_bucket', '203.0.113.7', 3), 0, 'another bucket has its own counter');
select throws_ok($$ select public.rate_limit_hit('Bad Bucket!', 'x', 3) $$, '22023', null, 'bucket names are checked');
select is(public.rate_limit_hit('day_bucket', 'x', 1, 86400), 0, 'a limit may count over a day');
select throws_ok($$ select public.rate_limit_hit('day_bucket', 'x', 1, 86401) $$, '22023', null, 'but no longer');
select throws_ok($$ select public.rate_limit_hit('test_bucket', 'x', 0) $$, '22023', null, 'the limit must be positive');
reset role;

select is((select count(*)::int from app.rate_limit_hits where bucket = 'test_bucket' and key_hash = 'old'), 0,
  'old windows are deleted');
select is((select count(*)::int from app.rate_limit_hits where key_hash like '%203.0.113.7%'), 0,
  'keys are stored hashed, not as raw IPs');
select is((select hits from app.rate_limit_hits
            where bucket = 'test_bucket' and key_hash = encode(extensions.digest('203.0.113.7', 'sha256'), 'hex')), 5,
  'one row per key and window counts every hit');

-- =============================================================================
-- B. Staff moves and loans
-- =============================================================================
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000028a1', 'owner28@shop.test'),
  ('00000000-0000-0000-0000-0000000028a2', 'manager-a28@shop.test'),
  ('00000000-0000-0000-0000-0000000028a3', 'manager-b28@shop.test'),
  ('00000000-0000-0000-0000-0000000028a4', 'waiter-one28@shop.test'),
  ('00000000-0000-0000-0000-0000000028a5', 'waiter-two28@shop.test'),
  ('00000000-0000-0000-0000-0000000028a6', 'outsider28@other.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000028f0', 'ร้านยี่สิบแปด', 'shop-twenty-eight', 'growth', '00000000-0000-0000-0000-0000000028a1');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028f0', 'สาขาเอ', 'A28'),
  ('00000000-0000-0000-0000-0000000028b2', '00000000-0000-0000-0000-0000000028f0', 'สาขาบี', 'B28');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000028f0', '00000000-0000-0000-0000-0000000028a2', 'branch_manager', '00000000-0000-0000-0000-0000000028b1'),
  ('00000000-0000-0000-0000-0000000028f0', '00000000-0000-0000-0000-0000000028a3', 'branch_manager', '00000000-0000-0000-0000-0000000028b2'),
  ('00000000-0000-0000-0000-0000000028f0', '00000000-0000-0000-0000-0000000028a4', 'waiter', '00000000-0000-0000-0000-0000000028b1'),
  ('00000000-0000-0000-0000-0000000028f0', '00000000-0000-0000-0000-0000000028a5', 'waiter', '00000000-0000-0000-0000-0000000028b1');
update public.profiles set display_name = 'น้องหนึ่ง' where user_id = '00000000-0000-0000-0000-0000000028a4';

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
create temp view today as select (now() at time zone 'Asia/Bangkok')::date as d;
grant select on today to authenticated;

-- Manager A sends waiter one to branch B for good.
select pg_temp.login('00000000-0000-0000-0000-0000000028a2');
select lives_ok($$ insert into ids values ('move', public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a4', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'permanent', null, null, 'ย้ายไปช่วยสาขาบี')) $$,
  'the source branch manager asks to move a waiter');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a4', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'permanent') $$,
  'PT409', null, 'one open request per person');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a3', '00000000-0000-0000-0000-0000000028b2',
    '00000000-0000-0000-0000-0000000028b1', 'permanent') $$,
  'PT403', null, 'nobody sends staff from a branch they do not manage');
select throws_ok($$ insert into public.staff_transfer_requests (tenant_id, user_id, role_key, from_branch_id, to_branch_id)
    values ('00000000-0000-0000-0000-0000000028f0', '00000000-0000-0000-0000-0000000028a5', 'waiter',
            '00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028b2') $$,
  '42501', null, 'requests cannot be written directly');
select throws_ok($$ select public.decide_staff_transfer((select v from ids where k = 'move'), true) $$,
  'PT404', null, 'the source manager cannot approve into another branch');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'loan', (select d from today) + 3, (select d from today) + 1) $$,
  'P0001', null, 'a loan cannot end before it starts');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'loan', (select d from today) - 1, (select d from today)) $$,
  'P0001', null, 'a loan cannot start in the past');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'loan', (select d from today), (select d from today) + 60) $$,
  'P0001', null, 'a loan lasts at most 60 days');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000028a4');
select throws_ok($$ select public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'permanent') $$,
  'PT403', null, 'a waiter cannot ask to move staff');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000028a6');
select is((select count(*)::int from public.staff_transfer_list('00000000-0000-0000-0000-0000000028f0')), 0,
  'people outside the shop see no requests');
select pg_temp.logout();

-- Manager B (receiving) sees it with the person's name and approves.
select pg_temp.login('00000000-0000-0000-0000-0000000028a3');
select is((select user_name || '|' || can_decide::text from public.staff_transfer_list('00000000-0000-0000-0000-0000000028f0')
            where id = (select v from ids where k = 'move')), 'น้องหนึ่ง|true',
  'the receiving manager sees the request and may decide it');
select lives_ok($$ select public.decide_staff_transfer((select v from ids where k = 'move'), true, 'ยินดีต้อนรับ') $$,
  'and approves it');
select throws_ok($$ select public.decide_staff_transfer((select v from ids where k = 'move'), false) $$,
  'PT409', null, 'a decided request cannot be decided again');
select pg_temp.logout();

select is((select array_agg(branch_id::text || ':' || (ends_at is null)::text order by ends_at nulls last)
             from public.role_assignments where user_id = '00000000-0000-0000-0000-0000000028a4'),
  array['00000000-0000-0000-0000-0000000028b1:false', '00000000-0000-0000-0000-0000000028b2:true'],
  'the move ends the role at the source branch and starts it at the receiving branch');

-- Manager B lends waiter one back to branch A from today for three days.
select pg_temp.login('00000000-0000-0000-0000-0000000028a3');
select lives_ok($$ insert into ids values ('loan', public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a4', '00000000-0000-0000-0000-0000000028b2',
    '00000000-0000-0000-0000-0000000028b1', 'loan', (select d from today), (select d from today) + 2)) $$,
  'manager B offers a three-day loan to branch A');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000028a2');
select lives_ok($$ select public.decide_staff_transfer((select v from ids where k = 'loan'), true) $$,
  'manager A (staff.loan) approves the loan');
select pg_temp.logout();

select is((select ends_at from public.role_assignments
            where transfer_request_id = (select v from ids where k = 'loan') and kind = 'loan'),
  ((select d from today) + 3)::timestamp at time zone 'Asia/Bangkok',
  'the loan ends after its last day in the branch''s time zone');

select pg_temp.login('00000000-0000-0000-0000-0000000028a4');
select ok('00000000-0000-0000-0000-0000000028b1'::uuid in (select app.my_branch_ids('order.read'))
      and '00000000-0000-0000-0000-0000000028b2'::uuid in (select app.my_branch_ids('order.read')),
  'during the loan the waiter works at both branches');
select pg_temp.logout();

-- A loan that starts later grants nothing yet.
select pg_temp.login('00000000-0000-0000-0000-0000000028a2');
select lives_ok($$ insert into ids values ('later', public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'loan', (select d from today) + 5, (select d from today) + 6)) $$,
  'manager A offers a loan starting in five days');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000028a3');
select lives_ok($$ select public.decide_staff_transfer((select v from ids where k = 'later'), true) $$,
  'manager B approves it');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000028a5');
select ok('00000000-0000-0000-0000-0000000028b2'::uuid not in (select app.my_branch_ids('order.read')),
  'a loan that has not started gives no access');
select pg_temp.logout();

-- Cancel and reject.
select pg_temp.login('00000000-0000-0000-0000-0000000028a2');
select lives_ok($$ insert into ids values ('cancel', public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'permanent')) $$,
  'manager A asks to move waiter two');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000028a3');
select throws_ok($$ select public.cancel_staff_transfer((select v from ids where k = 'cancel')) $$,
  'PT404', null, 'only the asker can cancel');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000028a2');
select lives_ok($$ select public.cancel_staff_transfer((select v from ids where k = 'cancel')) $$,
  'the asker cancels');
select lives_ok($$ insert into ids values ('reject', public.request_staff_transfer(
    '00000000-0000-0000-0000-0000000028a5', '00000000-0000-0000-0000-0000000028b1',
    '00000000-0000-0000-0000-0000000028b2', 'permanent')) $$,
  'and may ask again once nothing is pending');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000028a3');
select lives_ok($$ select public.decide_staff_transfer((select v from ids where k = 'reject'), false, 'คนพอแล้ว') $$,
  'the receiving manager rejects with a reason');
select pg_temp.logout();

select is((select array_agg(status::text || ':' || coalesce(decision_note, '-') order by status::text)
             from public.staff_transfer_requests where id in ((select v from ids where k = 'cancel'), (select v from ids where k = 'reject'))),
  array['cancelled:-', 'rejected:คนพอแล้ว'], 'cancelled and rejected requests are kept as history');
select ok(not exists (select 1 from public.role_assignments
                       where user_id = '00000000-0000-0000-0000-0000000028a5' and branch_id = '00000000-0000-0000-0000-0000000028b2'
                         and kind = 'permanent'),
  'a rejected move changes no roles');

select * from finish();
rollback;
