-- pgTAP: news and coupons sent to a group reach only that group, and only those in it who agreed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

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

create function pg_temp.server() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role'; end $$;


insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000005500a0', 'owner55@shop.test'), ('00000000-0000-0000-0000-0000005500a1', 'cashier55@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values ('00000000-0000-0000-0000-0000005500f0', 'ร้านทดสอบ 55', 'shop-fiftyfive', 'growth', '00000000-0000-0000-0000-0000005500a0');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000005500b0', '00000000-0000-0000-0000-0000005500f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values ('00000000-0000-0000-0000-0000005500f0', '00000000-0000-0000-0000-0000005500a1', 'cashier', '00000000-0000-0000-0000-0000005500b0');
-- a: December, female, ate here last week. b: December, male, last ate 80 days ago. c: December, female, never agreed to news.
-- d: no profile, never ate, joined long ago. e: no profile, joined today. f: their only recent bill was cancelled.
insert into public.customers (id, tenant_id, line_user_id, display_name, privacy_notice_version, privacy_consented_at, marketing_consent_at, first_seen_at)
select ('00000000-0000-0000-0000-000000550' || n || '0' || n)::uuid, '00000000-0000-0000-0000-0000005500f0', 'U' || repeat(l, 32), l, '1', now(), case when l <> 'c' then now() end,
       now() - case when l = 'e' then interval '0' else interval '200 days' end
  from (values (1, 'a'), (2, 'b'), (3, 'c'), (4, 'd'), (5, 'e'), (6, 'f')) v(n, l);
insert into public.customer_profiles (customer_id, tenant_id, birthday, gender) values
  ('00000000-0000-0000-0000-000000550101', '00000000-0000-0000-0000-0000005500f0', '1990-12-31', 'female'), ('00000000-0000-0000-0000-000000550202', '00000000-0000-0000-0000-0000005500f0', '1985-12-01', 'male'), ('00000000-0000-0000-0000-000000550303', '00000000-0000-0000-0000-0000005500f0', '1999-12-10', 'female');
insert into public.bills (id, tenant_id, branch_id, customer_id, status, opened_at, closed_at, voided_at, voided_by, void_reason, refund_method) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000005500f0', '00000000-0000-0000-0000-0000005500b0', '00000000-0000-0000-0000-000000550101', 'paid', now() - interval '7 days', now() - interval '7 days', null, null, null, null),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000005500f0', '00000000-0000-0000-0000-0000005500b0', '00000000-0000-0000-0000-000000550202', 'paid', now() - interval '80 days', now() - interval '80 days', null, null, null, null),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000005500f0', '00000000-0000-0000-0000-0000005500b0', '00000000-0000-0000-0000-000000550606', 'voided', now() - interval '3 days', now() - interval '3 days', now(), '00000000-0000-0000-0000-0000005500a0', 'ลงผิดโต๊ะ', 'cash');
insert into public.member_posts (id, tenant_id, kind, title) values ('00000000-0000-0000-0000-0000005500e1', '00000000-0000-0000-0000-0000005500f0', 'news', 'สุขสันต์วันเกิด');
insert into public.promotions (id, tenant_id, name, audience, kind, value) values ('00000000-0000-0000-0000-0000005500d1', '00000000-0000-0000-0000-0000005500f0', 'วันเกิด', 'coupon', 'amount', 50);

select pg_temp.login('00000000-0000-0000-0000-0000005500a0');
select public.save_line_token('00000000-0000-0000-0000-0000005500f0', repeat('t', 100));
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', null) ->> 'eligible')::int, 5, 'everyone who agreed');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{}') ->> 'eligible')::int, 5, 'no filter is everyone too');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 12}') ->> 'eligible')::int, 2, 'born in December: not the one who did not agree');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 1}') ->> 'eligible')::int, 0, 'nobody in January, and an empty birthday is no month');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 12, "gender": "female"}') ->> 'eligible')::int, 1, 'filters narrow together');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"cameWithin": 30}') ->> 'eligible')::int, 1, 'ate here lately; a cancelled bill is no visit');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"awayFor": 60}') ->> 'eligible')::int, 3, 'away for long, but not who joined today');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"awayFor": 90}') ->> 'eligible')::int, 2, 'the days count');
select throws_ok($$ select public.queue_line_post('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 13}') $$, 'P0001', null, 'a month that is not is refused, not ignored');
select throws_ok($$ select public.queue_line_post('00000000-0000-0000-0000-0000005500e1', '{"gender": null}') $$, 'P0001', null, 'an empty filter is refused, not ignored');
select throws_ok($$ select public.queue_line_post('00000000-0000-0000-0000-0000005500e1', '{"level": "gold"}') $$, 'P0001', null, 'an unknown filter is refused, not ignored');
select throws_ok($$ select public.queue_line_post('00000000-0000-0000-0000-0000005500e1', '[]') $$, 'P0001', null, 'something else is refused, not ignored');
select is(public.queue_line_post('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 12}'), 2, 'the news is queued for the group');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 12}') ->> 'eligible')::int, 0, 'who will not get it twice');
select is((public.line_post_status('00000000-0000-0000-0000-0000005500e1', null) ->> 'eligible')::int, 3, 'the others still can');
select is(public.queue_line_coupons('00000000-0000-0000-0000-0000005500d1', '{"birthMonth": 12, "gender": "male"}'), 1, 'coupons go to a group too');
select is((select customer_id from public.promotion_codes where promotion_id = '00000000-0000-0000-0000-0000005500d1'), '00000000-0000-0000-0000-000000550202'::uuid, 'to the right member');
select throws_like($$ select public.queue_line_coupons('00000000-0000-0000-0000-0000005500d1', '{"birthMonth": 1}') $$, '%ไม่มีสมาชิก%', 'an empty group issues nothing');
select is((public.line_coupon_status('00000000-0000-0000-0000-0000005500d1', '{"gender": "female"}') ->> 'eligible')::int, 1, 'the count matches');
select pg_temp.logout();
update public.customers set marketing_consent_at = null where id = '00000000-0000-0000-0000-000000550101';
select pg_temp.login('00000000-0000-0000-0000-0000005500a0');
select is(jsonb_array_length(public.take_line_post('00000000-0000-0000-0000-0000005500e1', 10) -> 'sends'), 1, 'someone who opted out while waiting gets nothing');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000005500a1');
select throws_ok($$ select public.line_post_status('00000000-0000-0000-0000-0000005500e1', '{"birthMonth": 12}') $$, 'PT404', null, 'a cashier cannot count birthdays this way');
select throws_ok($$ select app.in_segment('00000000-0000-0000-0000-0000005500f0', '00000000-0000-0000-0000-000000550101', '{"birthMonth": 12}') $$, '42501', null, 'nor by asking directly');
select pg_temp.logout();

select * from finish();
rollback;
