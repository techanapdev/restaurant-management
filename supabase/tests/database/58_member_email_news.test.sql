-- pgTAP: news by email goes only to members who asked for email (LINE does not count), pressed the link
-- sent to that address, have not stopped since, and whose address works. Once per post.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000005800a0', 'owner58@shop.test'), ('00000000-0000-0000-0000-0000005800a1', 'manager58@shop.test'), ('00000000-0000-0000-0000-0000005800a2', 'other58@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000005800f0', 'ร้านทดสอบ 58', 'shop-fiftyeight', 'growth', '00000000-0000-0000-0000-0000005800a0'),
  ('00000000-0000-0000-0000-0000005800f1', 'ร้านอื่น 58', 'other-fiftyeight', 'growth', '00000000-0000-0000-0000-0000005800a2');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000005800b0', '00000000-0000-0000-0000-0000005800f0', 'สาขาหนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values ('00000000-0000-0000-0000-0000005800f0', '00000000-0000-0000-0000-0000005800a1', 'branch_manager', '00000000-0000-0000-0000-0000005800b0');
-- All agreed to news on LINE. a, b, d: an email. c: none. d also at the other shop (e), same address.
insert into public.customers (id, tenant_id, line_user_id, display_name, privacy_notice_version, privacy_consented_at, marketing_consent_at) values
  ('00000000-0000-0000-0000-0000005800c1', '00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'a', 'old', now(), now()),
  ('00000000-0000-0000-0000-0000005800c2', '00000000-0000-0000-0000-0000005800f0', 'U'||repeat('b',32), 'b', 'old', now(), now()),
  ('00000000-0000-0000-0000-0000005800c3', '00000000-0000-0000-0000-0000005800f0', 'U'||repeat('c',32), 'c', 'old', now(), now()),
  ('00000000-0000-0000-0000-0000005800c4', '00000000-0000-0000-0000-0000005800f0', 'U'||repeat('d',32), 'd', 'old', now(), now()),
  ('00000000-0000-0000-0000-0000005800c5', '00000000-0000-0000-0000-0000005800f1', 'U'||repeat('e',32), 'e', 'old', now(), now());
insert into public.customer_profiles (customer_id, tenant_id, gender, email) values
  ('00000000-0000-0000-0000-0000005800c1', '00000000-0000-0000-0000-0000005800f0', 'female', 'a@members.test'),
  ('00000000-0000-0000-0000-0000005800c2', '00000000-0000-0000-0000-0000005800f0', 'male', 'b@members.test'),
  ('00000000-0000-0000-0000-0000005800c4', '00000000-0000-0000-0000-0000005800f0', null, 'd@members.test'),
  ('00000000-0000-0000-0000-0000005800c5', '00000000-0000-0000-0000-0000005800f1', null, 'd@members.test');
insert into public.member_posts (id, tenant_id, kind, title) values
  ('00000000-0000-0000-0000-0000005800e1', '00000000-0000-0000-0000-0000005800f0', 'news', 'ข่าวหนึ่ง'), ('00000000-0000-0000-0000-0000005800e2', '00000000-0000-0000-0000-0000005800f0', 'news', 'ข่าวสอง'),
  ('00000000-0000-0000-0000-0000005800e9', '00000000-0000-0000-0000-0000005800f1', 'news', 'ข่าวร้านอื่น');
insert into public.member_posts (id, tenant_id, kind, title, active) values ('00000000-0000-0000-0000-0000005800e3', '00000000-0000-0000-0000-0000005800f0', 'news', 'ซ่อนอยู่', false);
create temp table v (k text primary key, j jsonb);
grant all on v to authenticated, service_role;

-- Who may call what.
select ok(not has_function_privilege('authenticated', 'public.' || f, 'execute') and not has_function_privilege('anon', 'public.' || f, 'execute')
          and has_function_privilege('service_role', 'public.' || f, 'execute'), f || ' is for the server')
  from unnest(array['line_email_news_on(uuid,text,text,text)', 'line_email_news_off(uuid,text)', 'email_link_shop(text)', 'confirm_member_email(text)', 'unsubscribe_member_email(text)',
                    'save_email_links(jsonb)', 'stop_email(text[],text,uuid)', 'email_post_recipients(uuid[])', 'finish_email_post(jsonb)']) f;
select ok(not has_function_privilege('anon', 'public.' || f, 'execute'), f || ' needs a sign-in')
  from unnest(array['email_post_status(uuid,jsonb)', 'queue_email_post(uuid,jsonb)', 'take_email_post(uuid,int,boolean)']) f;
select ok(not has_table_privilege('authenticated', 'public.' || t, 'select, insert, update, delete'), t || ' is closed to users')
  from unnest(array['member_email_consents', 'member_email_links', 'email_stops', 'email_post_sends']) t;
select is(app.email_hash(' A@Members.TEST '), encode(sha256('a@members.test'), 'hex'), 'one address, one hash');

select pg_temp.login('00000000-0000-0000-0000-0000005800a0');
select is((public.email_post_status('00000000-0000-0000-0000-0000005800e1') ->> 'eligible')::int, 0, 'agreeing to LINE news is not agreeing to email');
select is(public.queue_email_post('00000000-0000-0000-0000-0000005800e1'), 0, 'so nothing is queued');
select pg_temp.logout();

-- Asking.
select pg_temp.server();
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'off', 'off until asked for');
select throws_like($$ select public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('c',32), 'v2', repeat('3',64)) $$, '%ใส่อีเมล%', 'no address, no email');
select throws_ok($$ select public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), '', repeat('1',64)) $$, 'P0001', null, 'the notice must have been shown');
select throws_ok($$ select public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', 'plain-token') $$, '23514', null, 'only a hash is stored');
select is(public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', repeat('1',64)) ->> 'email', 'a@members.test', 'the link goes to their address');
select throws_like($$ select public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', repeat('2',64)) $$, '%1 นาที%', 'not again within a minute');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'pending', 'waiting for the link');
select pg_temp.logout();
select is((select privacy_notice_version from public.customers where id = '00000000-0000-0000-0000-0000005800c1'), 'v2', 'the notice they saw is recorded');
select is((select count(*)::int from app.email_subscribers('00000000-0000-0000-0000-0000005800f0')), 0, 'nothing is sent before the link is pressed');

-- Confirming.
select pg_temp.server();
select is(public.email_link_shop(repeat('1',64)), 'ร้านทดสอบ 58', 'the page names the shop');
select is(public.email_link_shop(repeat('9',64)), null, 'and nothing for a made-up link');
select is(public.confirm_member_email(repeat('9',64)), false, 'a made-up link confirms nothing');
select is(public.confirm_member_email(repeat('1',64)), true, 'the link confirms');
select is(public.confirm_member_email(repeat('1',64)), true, 'pressed twice is still confirmed');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'on', 'on');
select is(public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', repeat('2',64)), null, 'already on: no more links');
select public.line_email_news_on('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('b',32), 'v2', repeat('4',64));
select pg_temp.logout();
update public.member_email_consents set confirm_expires_at = now() - interval '1 second' where customer_id = '00000000-0000-0000-0000-0000005800c2';
select pg_temp.server();
select is(public.confirm_member_email(repeat('4',64)), false, 'an old link is over');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('b',32)) ->> 'emailNews', 'off', 'and so is the asking');

-- Another address starts over; the same one, saved again, does not.
select public.line_set_profile('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', '1990-01-01', 'female', 'A@members.test');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'on', 'other details can change');
select public.line_set_profile('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32), 'v2', '1990-01-01', 'female', 'a2@members.test');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'off', 'a new address must be confirmed again');
select is(public.confirm_member_email(repeat('1',64)), false, 'the old link does not confirm the new address');
select pg_temp.logout();

-- a, b, d confirmed (d at both shops).
insert into public.member_email_consents (customer_id, tenant_id, privacy_version, confirm_hash, confirm_expires_at, confirmed_at)
select c.id, c.tenant_id, 'v2', md5(c.id::text) || md5(c.id::text), now(), now() from public.customers c join public.customer_profiles f on f.customer_id = c.id
 where c.tenant_id in ('00000000-0000-0000-0000-0000005800f0', '00000000-0000-0000-0000-0000005800f1')
on conflict (customer_id) do update set confirmed_at = now();

-- Sending.
select pg_temp.login('00000000-0000-0000-0000-0000005800a1');
select throws_ok($$ select public.email_post_status('00000000-0000-0000-0000-0000005800e1') $$, 'PT404', null, 'a branch manager cannot send for the brand');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000005800a0');
select throws_ok($$ select public.queue_email_post('00000000-0000-0000-0000-0000005800e9') $$, 'PT404', null, 'nor an owner for another shop');
select throws_ok($$ select public.take_email_post('00000000-0000-0000-0000-0000005800e9', 10) $$, 'PT404', null, 'in no step');
select throws_ok($$ select public.queue_email_post('00000000-0000-0000-0000-0000005800e3') $$, 'P0001', null, 'a hidden post is not sent');
select throws_ok($$ select public.queue_email_post('00000000-0000-0000-0000-0000005800e1', '{"vip": 1}') $$, 'P0001', null, 'an unknown filter is refused, not ignored');
select is((public.email_post_status('00000000-0000-0000-0000-0000005800e1') ->> 'eligible')::int, 3, 'three can get it');
select is(public.queue_email_post('00000000-0000-0000-0000-0000005800e1', '{"gender": "female"}'), 1, 'a group');
select is(public.queue_email_post('00000000-0000-0000-0000-0000005800e1'), 2, 'then the rest: nobody twice');
insert into v select 'take1', public.take_email_post('00000000-0000-0000-0000-0000005800e1', 10);
select is(jsonb_array_length((select j -> 'sends' from v where k = 'take1')), 3, 'all three are taken');
select ok((select j::text from v where k = 'take1') !~ '@', 'without their addresses');
select is(jsonb_array_length(public.take_email_post('00000000-0000-0000-0000-0000005800e1', 10) -> 'sends'), 0, 'and not taken twice');
select pg_temp.logout();

-- b withdraws between taking and sending.
select pg_temp.server();
select public.save_email_links(jsonb_build_array(jsonb_build_object('hash', repeat('b',64), 'customerId', '00000000-0000-0000-0000-0000005800c2', 'addressHash', encode(sha256('b@members.test'), 'hex')),
                                                 jsonb_build_object('hash', repeat('a',64), 'customerId', '00000000-0000-0000-0000-0000005800c1', 'addressHash', encode(sha256('a@members.test'), 'hex'))));
select is(public.email_link_shop(repeat('b',64)), 'ร้านทดสอบ 58', 'the stop page names the shop');
select public.unsubscribe_member_email(repeat('b',64));
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('b',32)) ->> 'emailNews', 'off', 'the stop link stops');
select public.unsubscribe_member_email(repeat('a',64));
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f0', 'U'||repeat('a',32)) ->> 'emailNews', 'on', 'a link sent to an old address does not stop the new one');
insert into v select 'to', public.email_post_recipients(array(select x::uuid from v, jsonb_array_elements_text(j -> 'sends') x where k = 'take1'));
select is((select string_agg(x ->> 'email', ',' order by x ->> 'email') from v, jsonb_array_elements(j) x where k = 'to'), 'a2@members.test,d@members.test', 'who withdrew is left out at the last moment');
-- a: sent; d: no answer from the provider, left as it is.
select public.finish_email_post((select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'status', 'sent')) from v, jsonb_array_elements(j) x where k = 'to' and x ->> 'email' like 'a2%'));
select pg_temp.logout();
update public.email_post_sends set taken_at = now() - interval '3 minutes' where status = 'sending';
select pg_temp.login('00000000-0000-0000-0000-0000005800a0');
select ok((select public.take_email_post('00000000-0000-0000-0000-0000005800e1', 10) -> 'sends' ? (x ->> 'id') from v, jsonb_array_elements(j) x where k = 'to' and x ->> 'email' like 'd%'), 'no answer: tried again under the same id');
select pg_temp.logout();
update public.email_post_sends set taken_at = now() - interval '3 minutes', first_try_at = now() - interval '24 hours' where status = 'sending';
select pg_temp.login('00000000-0000-0000-0000-0000005800a0');
select is(jsonb_array_length(public.take_email_post('00000000-0000-0000-0000-0000005800e1', 10, true) -> 'sends'), 0, 'after the provider forgot the id it is not risked twice');
select pg_temp.logout();

-- Bounce: stops the address everywhere, and shows on the post.
select pg_temp.server();
select public.stop_email(array[encode(sha256('a2@members.test'), 'hex')], 'bounce', (select id from public.email_post_sends where customer_id = '00000000-0000-0000-0000-0000005800c1'));
select public.stop_email(array[encode(sha256('d@members.test'), 'hex')], 'complaint');
select is(public.line_member_home('00000000-0000-0000-0000-0000005800f1', 'U'||repeat('e',32)) ->> 'emailNews', 'stopped', 'a complaint stops the address at every shop');
select throws_like($$ select public.line_email_news_on('00000000-0000-0000-0000-0000005800f1', 'U'||repeat('e',32), 'v2', repeat('5',64)) $$, '%อีเมลอื่น%', 'not even a confirmation goes there');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000005800a0');
select is((public.email_post_status('00000000-0000-0000-0000-0000005800e1') ->> 'bounced')::int, 1, 'the owner sees what bounced');
select is((public.email_post_status('00000000-0000-0000-0000-0000005800e2') ->> 'eligible')::int, 0, 'nobody is left for the next post');
select ok((public.export_member('00000000-0000-0000-0000-0000005800c1') #>> '{consent,emailNews,confirmedAt}') is not null, 'a member''s copy has this consent');
select is(public.erase_member('00000000-0000-0000-0000-0000005800c1') is not null, true, 'erasing works');
select pg_temp.logout();
select is((select count(*)::int from public.member_email_consents where customer_id = '00000000-0000-0000-0000-0000005800c1')
        + (select count(*)::int from public.member_email_links where customer_id = '00000000-0000-0000-0000-0000005800c1')
        + (select count(*)::int from public.email_post_sends where customer_id = '00000000-0000-0000-0000-0000005800c1'), 0, 'and takes it all along');

select * from finish();
rollback;
