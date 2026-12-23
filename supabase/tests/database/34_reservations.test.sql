-- pgTAP: table reservations. Online bookings follow the branch's rules and pick the smallest free
-- table; nobody can double-book a table for overlapping times; staff book, seat, cancel and mark
-- no-shows; the customer's link sees and cancels only their own booking.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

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
  ('00000000-0000-0000-0000-0000000034a0', 'owner34@shop.test'),
  ('00000000-0000-0000-0000-0000000034c0', 'waiter34@shop.test'),
  ('00000000-0000-0000-0000-0000000034c1', 'other34@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000034f0', 'ร้านสามสี่', 'shop-thirtyfour', 'growth', '00000000-0000-0000-0000-0000000034a0');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000034b0', '00000000-0000-0000-0000-0000000034f0', 'สาขาหนึ่ง', 'ONE'),
  ('00000000-0000-0000-0000-0000000034b1', '00000000-0000-0000-0000-0000000034f0', 'สาขาสอง', 'TWO');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034c0', 'waiter', '00000000-0000-0000-0000-0000000034b0'),
  ('00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034c1', 'waiter', '00000000-0000-0000-0000-0000000034b1');
insert into public.floor_areas (id, tenant_id, branch_id, name, width_cm, height_cm) values
  ('00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034b0', 'ในร้าน', 1000, 1000),
  ('00000000-0000-0000-0000-0000000034a2', '00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034b0', 'ระเบียง', 1000, 1000);
insert into public.dining_tables (id, tenant_id, branch_id, label, seats, area_id) values
  ('00000000-0000-0000-0000-0000000034d2', '00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034b0', 'A2', 2, '00000000-0000-0000-0000-0000000034a1'),
  ('00000000-0000-0000-0000-0000000034d4', '00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034b0', 'A4', 4, '00000000-0000-0000-0000-0000000034a1'),
  ('00000000-0000-0000-0000-0000000034d6', '00000000-0000-0000-0000-0000000034f0', '00000000-0000-0000-0000-0000000034b0', 'T6', 6, '00000000-0000-0000-0000-0000000034a2');

-- Tomorrow 18:00 Bangkok, a time inside the default hours (11:00-20:00, every 30 minutes).
create function pg_temp.at(p_hhmi text, p_days int default 1) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Bangkok')::date + p_days) + p_hhmi::time) at time zone 'Asia/Bangkok'
$$;

-- Settings: only branch.settings, and online booking starts off.
select pg_temp.login('00000000-0000-0000-0000-0000000034c0');
select throws_ok($$select public.save_reservation_settings('00000000-0000-0000-0000-0000000034b0',
  '{"enabled":true,"slotMinutes":30,"durationMinutes":90,"openTime":"11:00","lastTime":"20:00","days":[1,2,3,4,5,6,7],
    "maxParty":8,"minLeadMinutes":60,"maxDaysAhead":30,"graceMinutes":15}')$$,
  'PT403', null, 'a waiter cannot change booking settings');
select pg_temp.logout();

select is(public.booking_availability('00000000-0000-0000-0000-0000000034b0', current_date + 1, 2) -> 'slots',
  '[]'::jsonb, 'no times are offered while online booking is off');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'), 2,
  'ลูกค้า', '0812345678', 'v1')$$, 'P0001', 'ร้านยังไม่เปิดรับจองออนไลน์', 'online booking refused while off');

select pg_temp.login('00000000-0000-0000-0000-0000000034a0');
select lives_ok($$select public.save_reservation_settings('00000000-0000-0000-0000-0000000034b0',
  '{"enabled":true,"slotMinutes":30,"durationMinutes":90,"openTime":"11:00","lastTime":"20:00","days":[1,2,3,4,5,6,7],
    "maxParty":8,"minLeadMinutes":60,"maxDaysAhead":30,"graceMinutes":15,"note":"รอโต๊ะได้ 15 นาที"}')$$,
  'the owner turns online booking on');
select throws_ok($$select public.save_reservation_settings('00000000-0000-0000-0000-0000000034b0',
  '{"enabled":true,"slotMinutes":7,"durationMinutes":90,"openTime":"11:00","lastTime":"20:00","days":[1],
    "maxParty":8,"minLeadMinutes":60,"maxDaysAhead":30,"graceMinutes":15}')$$,
  'P0001', 'ค่าที่ตั้งอยู่นอกช่วงที่รับได้', 'settings outside the allowed values are refused');
select pg_temp.logout();

-- Availability: the evening slot exists with both zones; customers can't book outside the rules.
select ok(public.booking_availability('00000000-0000-0000-0000-0000000034b0', current_date + 1, 2) -> 'slots'
  @> jsonb_build_array(jsonb_build_object('time', '18:00')), '18:00 tomorrow is offered');
select is(jsonb_array_length(public.booking_availability('00000000-0000-0000-0000-0000000034b0', current_date + 1, 2) -> 'areas'),
  2, 'both zones are offered');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:10'), 2,
  'ลูกค้า', '0812345678', 'v1')$$, 'P0001', 'เวลานี้ไม่อยู่ในรอบที่รับจอง', 'off-slot times are refused');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'), 9,
  'ลูกค้า', '0812345678', 'v1')$$, 'P0001', 'จองออนไลน์ได้ไม่เกิน 8 คน กรุณาโทรหาร้าน', 'large parties are told to call');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'), 2,
  'ลูกค้า', '0812345678', null)$$, 'P0001', 'ต้องยอมรับการเก็บชื่อและเบอร์โทรเพื่อการจองก่อน', 'consent is required');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'), 2,
  'ลูกค้า', '12345', 'v1')$$, 'P0001', 'เบอร์โทรไม่ถูกต้อง', 'a bad phone is refused');

-- Smallest fitting table; then the next; then full.
create temp table booked (n int, j jsonb);
grant all on booked to authenticated;
insert into booked select 1, public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'), 2,
  'ลูกค้าหนึ่ง', '081-234-5678', 'v1');
select is((select t.label from public.reservation_tables rt join public.dining_tables t on t.id = rt.table_id
            where rt.reservation_id = (select (j ->> 'id')::uuid from booked where n = 1)), 'A2',
  'a couple gets the 2-seat table');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('19:00'), 2,
  'ลูกค้าหนึ่ง', '0812345678', 'v1')$$, 'PT409', null, 'the same phone cannot book twice on one day');
insert into booked select 2, public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:30'), 2,
  'ลูกค้าสอง', '0899999999', 'v1', '00000000-0000-0000-0000-0000000034a1');
select is((select t.label from public.reservation_tables rt join public.dining_tables t on t.id = rt.table_id
            where rt.reservation_id = (select (j ->> 'id')::uuid from booked where n = 2)), 'A4',
  'an overlapping booking in the same zone gets the next table');
select throws_ok($$select public.book_table_online('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:30'), 2,
  'ลูกค้าสาม', '0877777777', 'v1', '00000000-0000-0000-0000-0000000034a1')$$,
  'PT409', 'เวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น', 'the zone is full for that time');
select ok(not (public.booking_availability('00000000-0000-0000-0000-0000000034b0', current_date + 1, 2) -> 'slots'
  @> '[{"time":"18:30","areaIds":["00000000-0000-0000-0000-0000000034a1"]}]'), 'the full zone is no longer offered at 18:30');

-- The database itself refuses an overlapping hold, whoever writes it.
select throws_ok($$insert into public.reservation_tables (tenant_id, reservation_id, table_id, during)
  select tenant_id, id, '00000000-0000-0000-0000-0000000034d2', tstzrange(starts_at, ends_at)
    from public.reservations where id = (select (j ->> 'id')::uuid from booked where n = 2)$$,
  '23P01', null, 'two holds on one table cannot overlap');

-- Staff: waiters at the branch book a phone call; others can't; tables they pick must be free.
select pg_temp.login('00000000-0000-0000-0000-0000000034c1');
select throws_ok($$select public.create_reservation('00000000-0000-0000-0000-0000000034b0', pg_temp.at('12:00'), 2, 'โทรมา', null)$$,
  'PT404', null, 'staff of another branch cannot book here');
select is((select count(*)::int from public.reservations where branch_id = '00000000-0000-0000-0000-0000000034b0'), 0,
  'nor see its bookings');
select pg_temp.login('00000000-0000-0000-0000-0000000034c0');
select throws_ok($$select public.create_reservation('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:45'), 2, 'โทรมา', null,
  array['00000000-0000-0000-0000-0000000034d2'::uuid])$$, 'PT409', 'โต๊ะนี้ถูกจองช่วงเวลานี้แล้ว', 'a taken table cannot be picked');
select lives_ok($$select public.create_reservation('00000000-0000-0000-0000-0000000034b0', now() + interval '10 minutes', 8, 'งานเลี้ยง', '0811111111',
  array['00000000-0000-0000-0000-0000000034d2'::uuid, '00000000-0000-0000-0000-0000000034d6'::uuid], 120)$$,
  'a waiter books two tables together for a large party');
select is((select count(*)::int from public.reservations where branch_id = '00000000-0000-0000-0000-0000000034b0'), 3,
  'and sees the branch bookings');

-- No-show only after the grace period; seating opens the table session.
select throws_ok($$select public.set_reservation_status((select id from public.reservations where name = 'งานเลี้ยง'), 'no_show')$$,
  'P0001', null, 'no-show is refused before the grace period');
select ok(public.seat_reservation((select id from public.reservations where name = 'งานเลี้ยง')) is not null,
  'seating the party opens a table session');
select is((select s.guests_adult from public.table_sessions s join public.reservations r on r.session_id = s.id
            where r.name = 'งานเลี้ยง'), 8, 'with the booked party size');
select pg_temp.logout();

-- The customer's link: see and cancel their own booking; cancelling frees the table.
select is(public.reservation_by_token((select (j ->> 'token')::uuid from booked where n = 1)) ->> 'status', 'booked',
  'the link shows the booking');
select public.cancel_reservation_by_token((select (j ->> 'token')::uuid from booked where n = 1));
select ok(exists (select 1 from app.free_tables('00000000-0000-0000-0000-0000000034b0', pg_temp.at('18:00'),
  pg_temp.at('19:30'), 2) where label = 'A2'), 'cancelling frees the table');

select * from finish();
rollback;
