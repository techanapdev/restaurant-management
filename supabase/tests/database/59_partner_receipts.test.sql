-- pgTAP: one receipt per round, cancelled only from the end, and read by nobody but the partner's team.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);
create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000590' || p)::uuid $$;
create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.list(p_shop text default null) returns jsonb language sql stable as $$ select public.partner_receipt_list(pg_temp.u('e0'), pg_temp.u(p_shop)) $$;
create function pg_temp.receipt(p_due date) returns uuid language sql stable as $$
  select id from public.partner_receipts where tenant_id = pg_temp.u('f0') and due_on = p_due order by cancelled_at nulls first limit 1 $$;
create function pg_temp.this_month() returns numeric language sql stable as $$ select (public.partner_income(pg_temp.u('e0')) #>> '{months,11,amount}')::numeric $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- b0, b1 partner e0; c0 partner e1; d0 owns f0; a0 admin; f1 e0's too.
insert into auth.users (id, email) select pg_temp.u(x), x || '-59@shop.test' from unnest(array['a0','b0','b1','c0','d0']) x;
insert into public.platform_staff (user_id, role) values (pg_temp.u('a0'), 'admin');
insert into public.partners (id, name) values (pg_temp.u('e0'), 'พาร์ตเนอร์ 59'), (pg_temp.u('e1'), 'อื่น 59');
insert into public.partner_members (partner_id, user_id) values (pg_temp.u('e0'), pg_temp.u('b0')), (pg_temp.u('e0'), pg_temp.u('b1')), (pg_temp.u('e1'), pg_temp.u('c0'));
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by) values
  (pg_temp.u('f0'), 'หนึ่ง 59', 'one-59', 'growth', pg_temp.u('d0'), pg_temp.u('e0'), 'partner'),
  (pg_temp.u('f1'), 'สอง 59', 'two-59', 'growth', null, pg_temp.u('e0'), 'partner');
insert into public.partner_billing (tenant_id, partner_id, cycle, fee, due_on, due_day, last_paid_at) values
  (pg_temp.u('f0'), pg_temp.u('e0'), 'monthly', 900, '2027-01-31', 31, '2026-12-31 10:00+07'),
  (pg_temp.u('f1'), pg_temp.u('e0'), 'yearly', 12000, '2027-01-05', 5, null);

select is((select array_agg(p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
            and p.proname in ('partner_payment_received', 'cancel_partner_receipt', 'partner_receipt_list', 'partner_income')), null, 'nothing without signing in');

-- Receiving
select pg_temp.login('b0');
select is((pg_temp.list() ->> 'total')::int, 0, 'a round received before this has no made-up receipt');
select throws_ok($$ select public.partner_payment_received(pg_temp.u('f0'), '2027-01-31', 800) $$, 'PT409', null, 'not at an amount that has changed');
select is((select count(*)::int from public.partner_receipts), 0, 'and nothing is written');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-01-31', 900), '2027-02-28'::date, 'the round moves on');
select pg_temp.logout();
select pg_temp.login('b1');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-01-31', 900), '2027-02-28'::date, 'a colleague pressing too changes nothing');
select is((pg_temp.list() ->> 'total')::int, 1, 'one receipt for the round');
select is(pg_temp.list() #>> '{rows,0,recordedBy}', 'b0-59', 'by the one who recorded it');
select is(pg_temp.list() #>> '{rows,0,dueOn}', '2027-01-31', 'for the round that was due');
select is((pg_temp.list() #>> '{rows,0,amount}')::numeric, 900.00, 'at the fee of that day');
select public.set_partner_billing(pg_temp.u('f0'), 'monthly', 950, '2027-02-28');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-02-28', 950), '2027-03-31'::date, 'the next round, at the new fee');
select is(pg_temp.this_month(), 1850.00, 'the month adds up');
select is((public.partner_income(pg_temp.u('e0')) #>> '{months,11,receipts}')::int, 2, 'with how many');
select is(jsonb_array_length(public.partner_income(pg_temp.u('e0')) -> 'months'), 12, 'twelve months, empty ones too');

-- Cancelling
select throws_ok($$ select public.cancel_partner_receipt(pg_temp.receipt('2027-01-31'), 'บันทึกผิดร้าน') $$, 'P0001', null, 'only the last one');
select throws_ok($$ select public.cancel_partner_receipt(pg_temp.receipt('2027-02-28'), '  x ') $$, 'P0001', null, 'and with a reason');
select public.cancel_partner_receipt(pg_temp.receipt('2027-02-28'), ' บันทึกผิดร้าน ');
select results_eq($$ select due_on, due_day, fee from public.partner_billing where tenant_id = pg_temp.u('f0') $$, $$ values ('2027-02-28'::date, 31, 950.00) $$, 'the round is due again, still on the 31st');
select is((pg_temp.list() ->> 'total')::int, 2, 'the receipt stays');
select is(pg_temp.list() #>> '{rows,0,cancelReason}', 'บันทึกผิดร้าน', 'marked, with the reason');
select is(pg_temp.list() #>> '{rows,0,cancelledBy}', 'b1-59', 'and by whom');
select is(pg_temp.this_month(), 900.00, 'and no longer counts');
select lives_ok($$ select public.cancel_partner_receipt((select id from public.partner_receipts where due_on = '2027-02-28'), 'กดซ้ำ') $$, 'cancelling twice is no error');
select is((select due_on from public.partner_billing where tenant_id = pg_temp.u('f0')), '2027-02-28'::date, 'and moves nothing');
select is(public.partner_payment_received(pg_temp.u('f0'), '2027-02-28', 950), '2027-03-31'::date, 'the same round can then be received');
select public.set_partner_billing(pg_temp.u('f0'), 'monthly', 950, '2027-02-28');
select throws_ok($$ select public.partner_payment_received(pg_temp.u('f0'), '2027-02-28', 950) $$, 'P0001', null, 'but not twice by setting the date back');
select public.cancel_partner_receipt(pg_temp.receipt('2027-02-28'), 'ทดสอบ');
select public.cancel_partner_receipt(pg_temp.receipt('2027-01-31'), 'ทดสอบ');
select results_eq($$ select due_on, last_paid_at from public.partner_billing where tenant_id = pg_temp.u('f0') $$, $$ values ('2027-01-31'::date, '2026-12-31 10:00+07'::timestamptz) $$, 'back to where it started');
select public.partner_payment_received(pg_temp.u('f0'), '2027-01-31');
select public.partner_payment_received(pg_temp.u('f1'), '2027-01-05');
select is((pg_temp.list('f1') ->> 'total')::int, 1, 'one shop''s own history');
select is(jsonb_array_length(public.partner_receipt_list(pg_temp.u('e0'), null, 2, 3) -> 'rows'), 2, 'one page at a time');
select throws_ok($$ insert into public.partner_receipts (partner_id, shop_name, due_on, due_day, cycle, amount) values (pg_temp.u('e0'), 'x', now(), 1, 'monthly', 1) $$, '42501', null, 'only through the functions');
select pg_temp.logout();

-- Nobody else
select pg_temp.login('c0');
select is((select count(*)::int from public.partner_receipts), 0, 'another partner reads nothing');
select throws_ok($$ select pg_temp.list() $$, 'PT404', null, 'nor by asking');
select throws_ok($$ select public.partner_income(pg_temp.u('e0')) $$, 'PT404', null, 'nor the totals');
select pg_temp.logout();
select pg_temp.login('d0');
select is((select count(*)::int from public.partner_receipts), 0, 'nor does the shop''s owner');
select pg_temp.logout();
select pg_temp.login('a0');
select is((select count(*)::int from public.partner_receipts), 0, 'nor do we');
select throws_ok($$ select public.cancel_partner_receipt(pg_temp.receipt('2027-01-31'), 'ทดสอบ') $$, 'PT404', null, 'and we cancel nothing');
select public.take_over_tenant(pg_temp.u('f0'));
select pg_temp.logout();

-- After we take the shop over
select pg_temp.login('b0');
select is((select count(*)::int from jsonb_array_elements(pg_temp.list('f0') -> 'rows') r where r ->> 'cancelledAt' is null), 1, 'past receipts stay the partner''s');
select throws_ok($$ select public.partner_payment_received(pg_temp.u('f0'), '2027-02-28') $$, 'PT404', null, 'with no new ones');
select public.cancel_partner_receipt(pg_temp.receipt('2027-01-31'), 'บันทึกผิด');
select is((select due_on from public.partner_billing where tenant_id = pg_temp.u('f0')), '2027-02-28'::date, 'a mistake can still be cancelled, without touching the shop''s round');
select pg_temp.logout();
select * from finish();
rollback;
