-- pgTAP: preset discounts and member points. Cashiers use presets and
-- points; free amounts stay with managers; points move only when the bill
-- is paid, and a balance cannot be spent twice.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
  ('00000000-0000-0000-0000-00000000009a', 'owner9@shop.test'),
  ('00000000-0000-0000-0000-00000000009c', 'cashier9@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('00000000-0000-0000-0000-0000000009f0', 'ร้านเก้า', 'shop-nine', 'growth', '00000000-0000-0000-0000-00000000009a');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000009b0', '00000000-0000-0000-0000-0000000009f0', 'สาขาเก้า', 'NINE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000009f0', '00000000-0000-0000-0000-00000000009c', 'cashier', '00000000-0000-0000-0000-0000000009b0');
insert into public.menu_items (id, tenant_id, name, price) values
  ('00000000-0000-0000-0000-0000000009e1', '00000000-0000-0000-0000-0000000009f0', 'ข้าวมันไก่', 100);

-- A takeaway bill of 2 × 100 = 200 baht (no VAT or service by default policy).
create function pg_temp.bill(p_order uuid) returns uuid language plpgsql as $$
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', p_order, 'tenant_id', '00000000-0000-0000-0000-0000000009f0',
                                'branch_id', '00000000-0000-0000-0000-0000000009b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000009e1',
                                                  'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(p_order);
end $$;
grant execute on function pg_temp.bill to authenticated;

-- Brand setup by the owner: presets and the program (25 baht = 1 point, 1 point = 1 baht).
select pg_temp.login('00000000-0000-0000-0000-00000000009a');
select lives_ok($$ insert into public.discount_presets (id, tenant_id, name, kind, value) values
  ('00000000-0000-0000-0000-0000000009d1', '00000000-0000-0000-0000-0000000009f0', 'ลด 10%', 'percent', 10),
  ('00000000-0000-0000-0000-0000000009d2', '00000000-0000-0000-0000-0000000009f0', 'ลด 50 บาท', 'amount', 50) $$,
  'the owner adds preset buttons');
select throws_ok($$ insert into public.discount_presets (tenant_id, name, kind, value)
  values ('00000000-0000-0000-0000-0000000009f0', 'ฟรี', 'percent', 150) $$, '23514', null, 'a percent preset is at most 100');
select lives_ok($$ insert into public.loyalty_programs (tenant_id, baht_per_point, point_value, min_redeem)
  values ('00000000-0000-0000-0000-0000000009f0', 25, 1, 10) $$, 'and turns on points');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000009c');
select throws_ok($$ insert into public.discount_presets (tenant_id, name, kind, value)
  values ('00000000-0000-0000-0000-0000000009f0', 'ลดเอง', 'percent', 90) $$, '42501', null, 'a cashier cannot add presets');

create temp table b1 as select pg_temp.bill('00000000-0000-0000-0000-000000000901') as id;
grant select on b1 to authenticated;
select lives_ok($$ select public.apply_discount_preset((select id from b1), '00000000-0000-0000-0000-0000000009d1') $$,
  'the cashier applies "ลด 10%"');
select is((select (discount, total)::text from public.bills where id = (select id from b1)), '(20.00,180.00)', '10% of 200');
select throws_ok($$ select public.set_bill_discount((select id from b1), 70, 'ลูกค้าประจำ') $$, '42501', null,
  'free-form amounts stay with managers');

-- Members by phone: +66 and dashes are the same member.
select is(public.member_by_phone('00000000-0000-0000-0000-0000000009f0', '081-234-5678'), null, 'an unknown phone finds nobody');
select is(public.member_by_phone('00000000-0000-0000-0000-0000000009f0', '081-234-5678', 'คุณเอ', 'v1') ->> 'phone', '0812345678',
  'with a name the cashier adds the member');
select is(public.member_by_phone('00000000-0000-0000-0000-0000000009f0', '+66812345678') ->> 'name', 'คุณเอ',
  '+66 finds the same member');
select throws_ok($$ select public.member_by_phone('00000000-0000-0000-0000-0000000009f0', '12ab') $$, 'P0001', null,
  'phones are checked');

create temp table m as select (public.member_by_phone('00000000-0000-0000-0000-0000000009f0', '0812345678') ->> 'id')::uuid as id;
grant select on m to authenticated;
select public.set_bill_member((select id from b1), (select id from m));
select throws_ok($$ select public.redeem_points((select id from b1), 10) $$, 'P0001', null, 'no points yet: nothing to redeem');

-- Paying earns floor(180 / 25) = 7 points.
select public.record_payment(gen_random_uuid(), (select id from b1), 'cash', 180);
select is((select points from public.customers where id = (select id from m)), 7, 'paid: 7 points earned');
select pg_temp.logout();

-- Give the member 30 points, then spend 20 on a bill.
select pg_temp.login('00000000-0000-0000-0000-00000000009a');
select is(public.adjust_points((select id from m), 23, 'ย้ายแต้มจากระบบเดิม'), 30, 'the owner corrects the balance with a reason');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000009c');
create temp table b2 as select pg_temp.bill('00000000-0000-0000-0000-000000000902') as id;
create temp table b3 as select pg_temp.bill('00000000-0000-0000-0000-000000000903') as id;
grant select on b2, b3 to authenticated;
select public.set_bill_member((select id from b2), (select id from m));
select public.set_bill_member((select id from b3), (select id from m));
select throws_ok($$ select public.redeem_points((select id from b2), 5) $$, 'P0001', null, 'below the minimum redemption');
select public.redeem_points((select id from b2), 20);
select public.redeem_points((select id from b3), 20);
select is((select (discount, total)::text from public.bills where id = (select id from b2)), '(20.00,180.00)', '20 points take 20 baht off');
select throws_ok($$ select public.split_bill_evenly((select id from b2), 2) $$, 'P0001', null,
  'a bill with points is not split until the points come off');

select public.record_payment(gen_random_uuid(), (select id from b2), 'cash', 180);
select is((select points from public.customers where id = (select id from m)), 30 - 20 + 7, 'paid: 20 taken, 7 earned');
-- The same 30-point balance was also promised to b3: paying it now must fail.
select throws_ok($$ select public.record_payment(gen_random_uuid(), (select id from b3), 'cash', 180) $$, 'P0001', null,
  'points cannot be spent twice');
select is((select sum(delta)::int from public.points_ledger where customer_id = (select id from m)),
  (select points from public.customers where id = (select id from m)), 'the ledger adds up to the balance');
select pg_temp.logout();

select * from finish();
rollback;
