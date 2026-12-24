-- pgTAP: ratings after a meal, from a private link per paid bill.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('69000000-0000-0000-0000-0000000000' || n)::uuid $$;

insert into auth.users (id, email, aud, role) values
  (pg_temp.k('01'), 'owner69@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('02'), 'cashier69@test.local', 'authenticated', 'authenticated'),
  (pg_temp.k('03'), 'other69@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 69', 'shop-69', 'growth', pg_temp.k('01'), 'active'),
  (pg_temp.k('a2'), 'ร้านอื่น 69', 'shop-69b', 'growth', pg_temp.k('03'), 'active');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หลัก', 'MAIN');
insert into public.role_assignments (tenant_id, branch_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('b1'), pg_temp.k('02'), 'cashier', 'permanent');
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at) values
  (pg_temp.k('c1'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 100, now()),
  (pg_temp.k('c2'), pg_temp.k('a1'), pg_temp.k('b1'), 'open', 100, null),
  (pg_temp.k('c3'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 100, now() - interval '8 days'),
  (pg_temp.k('c4'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 100, now()),
  (pg_temp.k('c5'), pg_temp.k('a1'), pg_temp.k('b1'), 'paid', 100, now());
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

select pg_temp.login(pg_temp.k('02'));
select is(public.bill_feedback_link(pg_temp.k('c1')), null, 'no code until the branch asks for ratings');
select throws_ok(format('select public.set_feedback(%L, true)', pg_temp.k('b1')), 'PT403', null, 'a cashier can''t turn it on');
reset role;
select pg_temp.login(pg_temp.k('01'));
select lives_ok(format('select public.set_feedback(%L, true)', pg_temp.k('b1')), 'the owner can');
reset role;

select pg_temp.login(pg_temp.k('02'));
insert into ids select 'c1', public.bill_feedback_link(pg_temp.k('c1'));
insert into ids select 'c4', public.bill_feedback_link(pg_temp.k('c4'));
insert into ids select 'c5', public.bill_feedback_link(pg_temp.k('c5'));
select isnt((select v from ids where k = 'c1'), null, 'a paid bill has a code');
select is(public.bill_feedback_link(pg_temp.k('c1')), (select v from ids where k = 'c1'), 'the same one every time');
select is(public.bill_feedback_link(pg_temp.k('c2')), null, 'an unpaid bill has none');
select is(public.bill_feedback_link(pg_temp.k('c3')), null, 'nor an old one');
select throws_ok('select token from public.bill_feedback', '42501', null, 'staff can''t read the codes from the table');
select throws_ok(format('select public.leave_feedback(%L, 5)', (select v from ids where k = 'c1')), '42501', null, 'nor answer through the API');
reset role;
select pg_temp.login(pg_temp.k('03'));
select throws_ok(format('select public.bill_feedback_link(%L)', pg_temp.k('c1')), 'PT404', null, 'another shop finds no bill');
select throws_ok(format('select public.branch_feedback(%L, current_date, current_date)', pg_temp.k('b1')), 'PT404', null, 'nor the ratings');
reset role;

-- The customer.
select is(public.feedback_page((select v from ids where k = 'c1')) ->> 'state', 'open', 'the page is open');
select is(public.feedback_page((select v from ids where k = 'c1')) -> 'shop' ->> 'name', 'ร้าน 69', 'and names the shop');
select throws_ok($$ select public.feedback_page(gen_random_uuid()) $$, 'PT404', null, 'a made-up code finds nothing');
select throws_ok(format('select public.leave_feedback(%L, 6)', (select v from ids where k = 'c1')), '23514', null, 'scores are 1 to 5');
select throws_ok(format('select public.leave_feedback(%L, null)', (select v from ids where k = 'c1')), '23514', null, 'a score is needed');
select lives_ok(format('select public.leave_feedback(%L, 2, %L)', (select v from ids where k = 'c1'), '  รอนาน  '), 'an answer');
select lives_ok(format('select public.leave_feedback(%L, 2, %L)', (select v from ids where k = 'c1'), 'รอนาน'), 'sent twice is fine');
select throws_ok(format('select public.leave_feedback(%L, 5)', (select v from ids where k = 'c1')), 'PT409', null, 'changed is not');
select is(public.feedback_page((select v from ids where k = 'c1')) ->> 'state', 'done', 'and the page says thanks');
select public.leave_feedback((select v from ids where k = 'c4'), 5);
update public.bills set status = 'voided', voided_at = now(), void_reason = 'x' where id = pg_temp.k('c5');
select throws_ok(format('select public.leave_feedback(%L, 5)', (select v from ids where k = 'c5')), 'PT409', null, 'a cancelled bill can''t be rated');

-- The shop.
select pg_temp.login(pg_temp.k('01'));
create temp table report as select public.branch_feedback(pg_temp.k('b1'), (now() at time zone 'Asia/Bangkok')::date - 1, (now() at time zone 'Asia/Bangkok')::date) as r;
select is((select r -> 'scores' from report), '[0, 1, 0, 0, 1]'::jsonb, 'how many of each score');
select is((select (r ->> 'bills')::int from report), 2, 'out of the bills paid');
select is((select (r -> 'days' -> 0 ->> 'average')::numeric from report), 3.5, 'the day''s average');
select is((select r -> 'answers' -> 0 ->> 'comment' from report), 'รอนาน', 'the comment, trimmed');
select is((select jsonb_array_length(r -> 'answers') from report), 1, 'a good score without words is only counted');
reset role;

-- Printing, and keeping comments a year.
select ok(pg_get_functiondef('public.print_document'::regproc) ~ 'feedback_token', 'receipts carry the code');
select is(public.purge_feedback(), 0, 'nothing old yet');
update public.bill_feedback set answered_at = now() - interval '13 months' where bill_id = pg_temp.k('c1');
select is(public.purge_feedback(), 1, 'a comment over a year old is erased');
select is((select score::int from public.bill_feedback where bill_id = pg_temp.k('c1')), 2, 'its score stays');

select * from finish();
rollback;
