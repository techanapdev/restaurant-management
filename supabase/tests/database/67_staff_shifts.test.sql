-- pgTAP: shift schedule, clocking on a registered device, corrections, wages and labour cost.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.u(n int) returns uuid language sql as $$ select ('67000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.b(n int) returns uuid language sql as $$ select ('67000000-0000-0000-0000-0000000000b' || n)::uuid $$;

insert into auth.users (id, email) select pg_temp.u(n), n || '@s67.test' from generate_series(1, 6) n;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('67000000-0000-0000-0000-00000000000a', 'ร้านหกเจ็ด', 's67', 'growth', pg_temp.u(1), 'active'),
  ('67000000-0000-0000-0000-00000000000b', 'ร้านอื่น', 's67b', 'growth', pg_temp.u(5), 'active');
insert into public.branches (id, tenant_id, name, code) values
  (pg_temp.b(1), '67000000-0000-0000-0000-00000000000a', 'B1', 'B1'), (pg_temp.b(2), '67000000-0000-0000-0000-00000000000a', 'B2', 'B2');
-- 2 manages B1, 3 cashier and 4 kitchen work there, 6 is on loan from B2.
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, kind, starts_at, ends_at) values
  ('67000000-0000-0000-0000-00000000000a', pg_temp.u(2), 'branch_manager', pg_temp.b(1), 'permanent', now() - interval '90 days', null),
  ('67000000-0000-0000-0000-00000000000a', pg_temp.u(3), 'cashier', pg_temp.b(1), 'permanent', now() - interval '90 days', null),
  ('67000000-0000-0000-0000-00000000000a', pg_temp.u(4), 'kitchen', pg_temp.b(1), 'permanent', now() - interval '90 days', null),
  ('67000000-0000-0000-0000-00000000000a', pg_temp.u(6), 'waiter', pg_temp.b(2), 'permanent', now() - interval '90 days', null),
  ('67000000-0000-0000-0000-00000000000a', pg_temp.u(6), 'waiter', pg_temp.b(1), 'loan', now() - interval '20 days', now() + interval '2 days');
insert into public.pos_devices (id, tenant_id, branch_id, name, secret_hash, created_by) values
  ('67000000-0000-0000-0000-0000000000d1', '67000000-0000-0000-0000-00000000000a', pg_temp.b(1), 'iPad', repeat('6', 64), pg_temp.u(1)),
  ('67000000-0000-0000-0000-0000000000d2', '67000000-0000-0000-0000-00000000000a', pg_temp.b(2), 'iPad 2', repeat('7', 64), pg_temp.u(1));

create function pg_temp.shift(p_user int, p_date date, p_from time, p_to time, p_break int default 60) returns uuid language sql as $$
  select public.save_staff_shift(pg_temp.b(1), null, pg_temp.u(p_user), p_date, p_from, p_to, p_break, '')
$$;
create function pg_temp.clock(p_user int, p_device int default 1) returns jsonb language sql security definer as $$
  select public.staff_clock(('67000000-0000-0000-0000-0000000000d' || p_device)::uuid, repeat((5 + p_device)::text, 64), pg_temp.u(p_user))
$$;
create function pg_temp.back(p_user int, p_by interval) returns void language sql security definer as $$
  update public.staff_time_entries set clock_in = clock_in - p_by, clock_out = clock_out - p_by where user_id = pg_temp.u(p_user)
$$;

-- Schedule
select pg_temp.login(pg_temp.u(2));
select lives_ok($$ select pg_temp.shift(3, '2026-11-02', '10:00', '19:00') $$, 'a manager plans a shift');
select throws_ok($$ select pg_temp.shift(3, '2026-11-02', '18:00', '22:00') $$, 'P0001', null, 'not over another shift of the same person');
select lives_ok($$ select pg_temp.shift(3, '2026-11-03', '18:00', '02:00') $$, 'a shift can end after midnight');
select throws_ok($$ select pg_temp.shift(3, '2026-11-05', '08:00', '02:00') $$, 'P0001', null, 'but not longer than 16 hours');
select throws_ok($$ select pg_temp.shift(3, '2026-11-05', '08:00', '09:00', 60) $$, 'P0001', null, 'and not all break');
select throws_ok($$ select pg_temp.shift(5, '2026-11-02', '10:00', '19:00') $$, 'P0001', null, 'only people of the branch');
select throws_ok($$ select pg_temp.shift(6, (now() + interval '10 days')::date, '10:00', '19:00') $$, 'P0001', null, 'and only while on loan here');
select is(public.branch_shift_week(pg_temp.b(1), '2026-11-02') -> 'shifts' -> 1 ->> 'day', '2026-11-03', 'the week shows the shift on the day it starts');
select is(public.copy_shift_week(pg_temp.b(1), '2026-11-09'), 2, 'last week is copied');
select is(public.copy_shift_week(pg_temp.b(1), '2026-11-09'), 0, 'once');
select is((public.branch_shift_week(pg_temp.b(1), '2026-11-09') -> 'shifts' -> 0 ->> 'startsAt')::timestamptz, '2026-11-09 10:00+07'::timestamptz, 'at the same time of day');
select throws_ok($$ select public.branch_shift_week(pg_temp.b(2), '2026-11-02') $$, 'PT404', null, 'not another branch');
select lives_ok($$ select public.delete_staff_shift(pg_temp.b(1), (public.branch_shift_week(pg_temp.b(1), '2026-11-09') -> 'shifts' -> 1 ->> 'id')::uuid) $$, 'a shift can go');
select throws_ok($$ select * from public.staff_shifts $$, '42501', null, 'the table is closed');
select pg_temp.login(pg_temp.u(3));
select throws_ok($$ select pg_temp.shift(3, '2026-11-06', '10:00', '19:00') $$, 'PT404', null, 'a cashier plans nothing');
select throws_ok($$ select public.branch_labour(pg_temp.b(1), '2026-11-01', '2026-11-30') $$, 'PT404', null, 'and sees no labour cost');
select throws_ok($$ select public.staff_clock('67000000-0000-0000-0000-0000000000d1', repeat('6', 64), auth.uid()) $$, '42501', null, 'nor clocks in past the server');

-- Clocking
reset role;
select is(pg_temp.clock(3) ->> 'status', 'in', 'clocked in on the shop device');
select is(pg_temp.clock(3) ->> 'status', 'in', 'a second tap changes nothing');
select throws_ok($$ select public.staff_clock('67000000-0000-0000-0000-0000000000d1', repeat('0', 64), pg_temp.u(3)) $$, 'PT403', null, 'not from an unknown device');
select throws_ok($$ select pg_temp.clock(3, 2) $$, 'PT404', null, 'nor at a branch they do not work at');
select pg_temp.back(3, interval '4 hours');
select is((pg_temp.clock(3) ->> 'minutes')::int, 240, 'clocked out with the time worked');
select is(pg_temp.clock(3) ->> 'status', 'out', 'a second tap after leaving changes nothing');
select pg_temp.clock(6);
select pg_temp.back(6, interval '10 minutes');
select throws_ok($$ select pg_temp.clock(6, 2) $$, 'P0001', null, 'someone clocked in at one branch leaves there first');
select pg_temp.back(6, interval '20 hours');
select is(pg_temp.clock(6, 2) ->> 'missed', 'true', 'a forgotten clock-out does not block the next day');
select is((select count(*)::int from public.staff_time_entries where user_id = pg_temp.u(6) and missed_out), 1, 'and waits for a manager');

-- Break from the shift
insert into public.staff_shifts (tenant_id, branch_id, user_id, starts_at, ends_at, break_minutes)
values ('67000000-0000-0000-0000-00000000000a', pg_temp.b(1), pg_temp.u(4), now() - interval '5 hours', now() + interval '4 hours', 60);
insert into public.staff_time_entries (tenant_id, branch_id, user_id, shift_id, clock_in)
values ('67000000-0000-0000-0000-00000000000a', pg_temp.b(1), pg_temp.u(4), app.shift_near(pg_temp.b(1), pg_temp.u(4), now()), now() - interval '5 hours');
select is((pg_temp.clock(4) ->> 'minutes')::int, 240, 'the planned break is taken off');

-- Corrections
select pg_temp.login(pg_temp.u(2));
select throws_ok($$ select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(2), '2026-11-02 10:00+07', '2026-11-02 18:00+07', 0, 'ลืมลงเวลา') $$, 'PT403', null, 'nobody writes their own hours');
select throws_ok($$ select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(3), '2026-11-02 10:00+07', '2026-11-02 18:00+07', 0, '') $$, 'P0001', null, 'a reason is needed');
select lives_ok($$ select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(3), '2026-11-02 10:12+07', '2026-11-02 19:12+07', 60, 'ลืมลงเวลา') $$, 'a manager adds forgotten hours');
select throws_ok($$ select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(3), '2026-11-02 12:00+07', '2026-11-02 13:00+07', 0, 'ซ้ำ ๆ') $$, 'P0001', null, 'not twice for the same time');
select is((select jsonb_path_query_first(public.branch_shift_week(pg_temp.b(1), '2026-11-02'), '$.entries[0].minutes'))::int, 480, 'eight hours');
select isnt((public.branch_shift_week(pg_temp.b(1), '2026-11-02') -> 'entries' -> 0 ->> 'shiftId'), null, 'tied to its shift');
reset role;
select is((select count(*)::int from public.audit_log where table_name = 'staff_time_entries' and actor_user_id = pg_temp.u(2)), 1, 'corrections are in the history');

-- Wages
select pg_temp.login(pg_temp.u(2));
select lives_ok($$ select public.set_staff_wage(pg_temp.b(1), pg_temp.u(3), 'hourly', 60, '2026-11-01') $$, 'a manager sets a wage');
select lives_ok($$ select public.set_staff_wage(pg_temp.b(1), pg_temp.u(3), 'hourly', 80, '2026-11-03') $$, 'and a raise');
select throws_ok($$ select public.set_staff_wage(pg_temp.b(1), pg_temp.u(2), 'monthly', 90000, '2026-11-01') $$, 'PT403', null, 'not their own');
select pg_temp.login(pg_temp.u(1));
select lives_ok($$ select public.set_staff_wage(pg_temp.b(1), pg_temp.u(2), 'monthly', 30000, '2026-11-01') $$, 'the owner sets the manager''s');
reset role;
insert into public.table_sessions (id, tenant_id, branch_id, label) values ('67000000-0000-0000-0000-0000000000e1', '67000000-0000-0000-0000-00000000000a', pg_temp.b(1), 'T1');
insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, vat, total, closed_at)
values ('67000000-0000-0000-0000-0000000000f1', '67000000-0000-0000-0000-00000000000a', pg_temp.b(1), '67000000-0000-0000-0000-0000000000e1', 'paid', 5350, 350, 5350, '2026-11-02 20:00+07');

select pg_temp.login(pg_temp.u(1));
create function pg_temp.day(n int, k text) returns numeric language sql as $$
  select (public.branch_labour(pg_temp.b(1), '2026-11-02', '2026-11-08') -> 'days' -> n ->> k)::numeric
$$;
select is(pg_temp.day(0, 'cost'), 1480::numeric, 'cost of a day: 8 hours at 60 and a thirtieth of 30,000');
select is(pg_temp.day(0, 'sales'), 5000::numeric, 'next to sales before VAT');
select is(pg_temp.day(1, 'cost'), 1000::numeric, 'a monthly wage costs on days off too');
select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(3), '2026-11-04 10:00+07', '2026-11-04 12:00+07', 0, 'เพิ่มให้');
select is(pg_temp.day(2, 'cost'), 1160::numeric, 'after the raise the new rate counts');
select public.save_time_entry(pg_temp.b(1), null, pg_temp.u(4), '2026-11-05 10:00+07', '2026-11-05 12:00+07', 0, 'เพิ่มให้');
select is(public.branch_labour(pg_temp.b(1), '2026-11-02', '2026-11-08') -> 'days' -> 3 ->> 'known', 'false', 'a day with someone without a wage says so');
select pg_temp.login(pg_temp.u(2));
create function pg_temp.person(n int) returns jsonb language sql as $$
  select p from jsonb_array_elements(public.branch_labour(pg_temp.b(1), '2026-11-02', '2026-11-08') -> 'people') p where p ->> 'userId' = pg_temp.u(n)::text
$$;
select is(pg_temp.person(3) -> 'wage' ->> 'rate', '80.00', 'the manager sees the wages of the team');
select ok(pg_temp.person(2) ->> 'cost' is null and pg_temp.person(2) ->> 'wage' is null, 'their own row carries no amounts');
select void_time_entry(pg_temp.b(1), (public.branch_shift_week(pg_temp.b(1), '2026-11-02') -> 'entries' -> 0 ->> 'id')::uuid, 'ลงผิดคน');
select is(pg_temp.day(0, 'cost'), 1000::numeric, 'voided hours cost nothing');

-- Own view
select pg_temp.login(pg_temp.u(4));
select is(jsonb_array_length(public.my_work() -> 'shifts'), 1, 'staff see their own shifts');

select * from finish();
rollback;
