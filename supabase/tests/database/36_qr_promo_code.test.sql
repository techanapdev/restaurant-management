-- pgTAP: a customer enters a promotion code from the table's QR page. It gives
-- nothing by itself: staff apply it at checkout, where every rule is checked.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
grant execute on function pg_temp.login(uuid), pg_temp.logout() to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000360a0', 'owner36@shop.test'),
  ('00000000-0000-0000-0000-0000000360a1', 'manager36@shop.test'),
  ('00000000-0000-0000-0000-0000000360c0', 'cashier36@shop.test'),
  ('00000000-0000-0000-0000-0000000360a2', 'other36@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000360f0', 'ร้านทดสอบ 36', 'shop-thirtysix', 'growth', '00000000-0000-0000-0000-0000000360a0'),
  ('00000000-0000-0000-0000-0000000360f1', 'ร้านอื่น 36', 'other-thirtysix', 'growth', '00000000-0000-0000-0000-0000000360a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000360b0', '00000000-0000-0000-0000-0000000360f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000360f0', '00000000-0000-0000-0000-0000000360a1', 'branch_manager', '00000000-0000-0000-0000-0000000360b0'),
  ('00000000-0000-0000-0000-0000000360f0', '00000000-0000-0000-0000-0000000360c0', 'cashier', '00000000-0000-0000-0000-0000000360b0');
insert into public.menu_items (id, tenant_id, name, price) values ('00000000-0000-0000-0000-0000000360e1', '00000000-0000-0000-0000-0000000360f0', 'ข้าวมันไก่', 100);

-- A takeaway bill of 2 x 100 = 200 baht.
create function pg_temp.bill() returns uuid language plpgsql as $$
declare o uuid := gen_random_uuid();
begin
  perform public.sync_orders(jsonb_build_array(jsonb_build_object(
    'order', jsonb_build_object('id', o, 'tenant_id', '00000000-0000-0000-0000-0000000360f0', 'branch_id', '00000000-0000-0000-0000-0000000360b0', 'channel', 'takeaway', 'client_created_at', now()),
    'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'menu_item_id', '00000000-0000-0000-0000-0000000360e1', 'name', 'x', 'qty', 2, 'unit_price', 1)))));
  return public.prepare_session_bill(o);
end $$;
create function pg_temp.pay(p_bill uuid, p_method public.payment_method default 'cash') returns void language plpgsql as $$
begin
  perform public.record_payment(gen_random_uuid(), p_bill, p_method, (select total from public.bills where id = p_bill));
end $$;
grant execute on function pg_temp.bill(), pg_temp.pay(uuid, public.payment_method) to authenticated;
create temp table v (k text primary key, id uuid, code text);
grant all on v to authenticated, anon, service_role;

insert into public.dining_tables (id, tenant_id, branch_id, label, seats, qr_token) values
  ('00000000-0000-0000-0000-0000000360d1', '00000000-0000-0000-0000-0000000360f0', '00000000-0000-0000-0000-0000000360b0', 'A1', 4, '00000000-0000-0000-0000-0000000360d8'), ('00000000-0000-0000-0000-0000000360d2', '00000000-0000-0000-0000-0000000360f0', '00000000-0000-0000-0000-0000000360b0', 'A2', 4, '00000000-0000-0000-0000-0000000360d9');
create function pg_temp.guest() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
grant execute on function pg_temp.guest() to anon, authenticated;

select pg_temp.guest();
select is(public.qr_promo('00000000-0000-0000-0000-0000000360d8') ->> 'available', 'false', 'a closed table has nothing to enter');
select throws_ok($$ select public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', 'SAVE10') $$, 'P0001', null, 'and takes no code');
select throws_ok($$ select public.qr_promo('00000000-0000-0000-0000-000000036fff') $$, 'PT404', null, 'an unknown QR is refused');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000360a0');
insert into public.promotions (id, tenant_id, name, audience, kind, value, min_subtotal, ends_at) values
  ('00000000-0000-0000-0000-000000036001', '00000000-0000-0000-0000-0000000360f0', 'ลด 10%', 'code', 'percent', 10, 100, null),
  ('00000000-0000-0000-0000-000000036002', '00000000-0000-0000-0000-0000000360f0', 'คูปอง 50', 'coupon', 'amount', 50, 0, null),
  ('00000000-0000-0000-0000-000000036003', '00000000-0000-0000-0000-0000000360f0', 'หมดแล้ว', 'code', 'amount', 5, 0, now() - interval '1 day');
select public.add_promo_code('00000000-0000-0000-0000-000000036001', 'SAVE10'), public.add_promo_code('00000000-0000-0000-0000-000000036003', 'LATE');
insert into v (k, id) values ('s', public.open_table_session('00000000-0000-0000-0000-0000000360b0', array['00000000-0000-0000-0000-0000000360d1']::uuid[], 2, 0));
select pg_temp.logout();

select pg_temp.guest();
select is(public.qr_promo('00000000-0000-0000-0000-0000000360d8') ->> 'available', 'true', 'an open table may enter a code');
select is(public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', ' save 10 ') ->> 'promotion', 'ลด 10%', 'the customer sees what the code gives');
select is(public.qr_promo('00000000-0000-0000-0000-0000000360d8') -> 'entered' ->> 'code', 'SAVE10', 'and it is remembered for the table');
select is(public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', 'LATE') ->> 'message', 'โปรโมชันนี้หมดเวลาแล้ว', 'an ended code says so');
select is(public.qr_promo('00000000-0000-0000-0000-0000000360d8') -> 'entered' ->> 'code', 'SAVE10', 'a refused code leaves the good one');
select throws_ok($$ select * from public.session_promo_codes $$, '42501', null, 'customers cannot read the table');
select ok(not has_function_privilege('anon', 'app.promo_code_info(uuid,uuid,text)', 'execute'), 'nor check codes without a table');
select pg_temp.logout();

-- Staff see it and apply it; other shops don't.
select pg_temp.login('00000000-0000-0000-0000-0000000360c0');
select is((select code from public.session_promo_codes where session_id = (select id from v where k = 's')), 'SAVE10', 'the cashier sees the code');
select throws_ok($$ update public.session_promo_codes set code = 'X' $$, '42501', null, 'but cannot write it directly');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000360a2');
select is((select count(*)::int from public.session_promo_codes), 0, 'another shop sees none');
select pg_temp.logout();
select is((select count(*)::int from public.bills where session_id = (select id from v where k = 's') and discount > 0), 0, 'entering a code discounts nothing by itself');

-- Guessing stops after 10 wrong codes, for that table only.
select pg_temp.guest();
do $$ begin for i in 1..9 loop perform public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', 'GUESS' || i); end loop; end $$;
select matches(public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', 'SAVE10') ->> 'message', 'ลองโค้ดผิดหลายครั้ง', 'ten wrong tries: only staff can enter a code now');
select is(public.qr_set_promo_code('00000000-0000-0000-0000-0000000360d8', null) ->> 'ok', 'true', 'the customer can still take the code off');
select is(public.qr_promo('00000000-0000-0000-0000-0000000360d8') -> 'entered', 'null'::jsonb, 'and it is gone');
select pg_temp.logout();

select * from finish();
rollback;
