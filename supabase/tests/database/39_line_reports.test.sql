-- pgTAP: daily close in LINE. Only the owner picks the chats; a chat is linked
-- with a one-time code; it sees only its own branches; closes queue messages.
begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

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


insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000390a0', 'owner39@shop.test'), ('00000000-0000-0000-0000-0000000390a1', 'manager39@shop.test'), ('00000000-0000-0000-0000-0000000390a2', 'other39@shop.test'), ('00000000-0000-0000-0000-0000000390a3', 'managertwo39@shop.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000390f0', 'ร้านทดสอบ 39', 'shop-thirtynine', 'growth', '00000000-0000-0000-0000-0000000390a0'),
  ('00000000-0000-0000-0000-0000000390f1', 'ร้านอื่น 39', 'other-thirtynine', 'growth', '00000000-0000-0000-0000-0000000390a2');
insert into public.branches (id, tenant_id, name, code) values
  ('00000000-0000-0000-0000-0000000390b0', '00000000-0000-0000-0000-0000000390f0', 'สาขาหนึ่ง', 'ONE'), ('00000000-0000-0000-0000-0000000390b1', '00000000-0000-0000-0000-0000000390f0', 'สาขาสอง', 'TWO'), ('00000000-0000-0000-0000-0000000390b9', '00000000-0000-0000-0000-0000000390f1', 'สาขาร้านอื่น', 'OTH');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000390f0', '00000000-0000-0000-0000-0000000390a1', 'branch_manager', '00000000-0000-0000-0000-0000000390b0'), ('00000000-0000-0000-0000-0000000390f0', '00000000-0000-0000-0000-0000000390a3', 'branch_manager', '00000000-0000-0000-0000-0000000390b1');
create temp table v (k text primary key, id uuid, code text, j jsonb);
grant all on v to authenticated, anon, service_role;
create function pg_temp.g(n text) returns text language sql as $$ select 'C' || repeat(n, 32) $$;
create function pg_temp.chat(p_label text, p_branches uuid[], p_daily time default null, p_sales boolean default false, p_cash boolean default false) returns uuid language sql as $$
  select public.save_line_chat('00000000-0000-0000-0000-0000000390f0', null, p_label, p_branches, true, p_daily, true, p_sales, p_cash) $$;
grant execute on function pg_temp.g(text), pg_temp.chat(text, uuid[], time, boolean, boolean) to authenticated, service_role;

-- Who may set it up.
select pg_temp.login('00000000-0000-0000-0000-0000000390a1');
select throws_ok($$ select public.save_line_secret('00000000-0000-0000-0000-0000000390f0', repeat('a', 32)) $$, 'PT403', null, 'a manager cannot set the channel secret');
select throws_ok($$ select pg_temp.chat('x', null) $$, 'PT403', null, 'nor add a chat');
select pg_temp.logout();
select ok(not has_function_privilege('authenticated', 'public.' || f, 'execute'), 'signed-in users cannot call ' || f)
  from unnest(array['line_bot_secret(uuid)', 'line_report_data(uuid,date,uuid)', 'link_line_chat(uuid,text,text,text)',
                    'take_line_reports(int,uuid,uuid)', 'line_top_items(uuid,int)']) f;
select ok(not has_column_privilege('authenticated', 'public.line_chats', 'line_id', 'select'), 'nor read LINE ids');
select ok(not has_table_privilege('authenticated', 'public.line_chats', 'insert, update, delete'), 'nor write chats directly');

select pg_temp.login('00000000-0000-0000-0000-0000000390a0');
select throws_ok($$ select public.save_line_secret('00000000-0000-0000-0000-0000000390f0', 'short') $$, 'P0001', null, 'a wrong secret is refused');
select public.save_line_secret('00000000-0000-0000-0000-0000000390f0', repeat('a', 32));
select public.save_line_token('00000000-0000-0000-0000-0000000390f0', repeat('t', 100));
select throws_ok($$ select pg_temp.chat('x', array['00000000-0000-0000-0000-0000000390b9']::uuid[]) $$, 'P0001', null, 'another shop''s branch is refused');
select throws_ok($$ select pg_temp.chat('x', '{}') $$, 'P0001', null, 'so is no branch at all');
select throws_ok($$ select pg_temp.chat(' ', null) $$, 'P0001', null, 'and no name');
insert into v (k, id) values ('all', pg_temp.chat('เจ้าของ', null, null, true)), ('one', pg_temp.chat('กลุ่มสาขาหนึ่ง', array['00000000-0000-0000-0000-0000000390b0']::uuid[])), ('late', pg_temp.chat('หมดอายุ', null));
update v set code = (select link_code from public.line_chats c where c.id = v.id);
select matches((select code from v where k = 'all'), '^[A-Z0-9]{8}$', 'a new chat has a code');
select throws_ok(format('select public.queue_line_test(%L)', (select id from v where k = 'all')), 'P0001', null, 'an unlinked chat gets no test');
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000390a2');
select is((select count(*) from public.line_chats), 0::bigint, 'another shop''s owner sees no chats');
select throws_ok(format('select public.remove_line_chat(%L)', (select id from v where k = 'all')), 'PT404', null, 'nor removes one');
select pg_temp.logout();

-- Linking.
update public.line_chats set code_expires_at = now() - interval '1 second' where id = (select id from v where k = 'late');
select pg_temp.server();
select is(public.line_bot_secret('00000000-0000-0000-0000-0000000390f0'), repeat('a', 32), 'the server reads the secret');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', 'WRONGCOD', 'group', pg_temp.g('1')), null, 'a wrong code links nothing');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f1', (select code from v where k = 'all'), 'group', pg_temp.g('1')), null, 'nor does a code of another shop');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', (select code from v where k = 'late'), 'group', pg_temp.g('1')), null, 'nor an expired one');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', lower((select code from v where k = 'all')), 'user', 'U' || repeat('0', 32)) ->> 'label', 'เจ้าของ', 'the code links the chat');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', (select code from v where k = 'all'), 'group', pg_temp.g('2')), null, 'once only');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', (select code from v where k = 'one'), 'user', 'U' || repeat('0', 32)) ->> 'already', 'true', 'a chat is linked once per shop');
select is(public.link_line_chat('00000000-0000-0000-0000-0000000390f0', (select code from v where k = 'one'), 'group', pg_temp.g('1')) ->> 'already', 'false', 'and the code is still good elsewhere');
select is(public.line_chat_answering('00000000-0000-0000-0000-0000000390f0', pg_temp.g('9')), null, 'the bot has nothing to say in an unknown chat');
select is(public.line_chat_answering('00000000-0000-0000-0000-0000000390f1', pg_temp.g('1')), null, 'nor for another shop');
select is(public.line_chat_answering('00000000-0000-0000-0000-0000000390f0', pg_temp.g('1')), (select jsonb_build_object('id', id, 'showSales', false) from v where k = 'one'), 'it answers in a linked one');
select pg_temp.logout();

-- Closing a day.
select pg_temp.login('00000000-0000-0000-0000-0000000390a3');
insert into v (k, id) values ('close2', public.close_day('00000000-0000-0000-0000-0000000390b1'));
select pg_temp.logout();
select is((select array_agg(chat_id) from public.line_reports), array[(select id from v where k = 'all')], 'a close goes to the chats that follow the branch');
select pg_temp.login('00000000-0000-0000-0000-0000000390a1');
insert into v (k, id) values ('close1', public.close_day('00000000-0000-0000-0000-0000000390b0'));
select pg_temp.logout();
select is((select count(*) from public.line_reports where day_close_id = (select id from v where k = 'close1')), 2::bigint, 'both chats for the first branch');
delete from public.day_closes where id = (select id from v where k = 'close1');
select is((select count(*) from public.line_reports), 1::bigint, 'a removed close takes its messages along');

select pg_temp.server();
insert into v (k, j) values ('dall', public.line_report_data((select id from v where k = 'all'), null, (select id from v where k = 'close2'))),
                            ('done', public.line_report_data((select id from v where k = 'one')));
select is(jsonb_array_length((select j -> 'branches' from v where k = 'dall')), 2, 'the owner''s chat sees both branches');
select is((select jsonb_agg(b -> 'closed' order by b ->> 'name') from v, jsonb_array_elements(j -> 'branches') b where k = 'dall'),
          (select jsonb_agg(x) from (select id = '00000000-0000-0000-0000-0000000390b1' as x from public.branches where tenant_id = '00000000-0000-0000-0000-0000000390f0' order by name) s), 'and which one is not closed');
select is((select j -> 'branches' -> 0 ->> 'name' from v where k = 'done'), 'สาขาหนึ่ง', 'the group sees its own branch');
select is(jsonb_array_length((select j -> 'branches' from v where k = 'done')), 1, 'and no other');
select is((select j -> 'branches' -> 0 -> 'cashDifference' from v where k = 'done'), 'null'::jsonb, 'cash over/short is hidden unless switched on');
select is((select j -> 'branches' -> 0 -> 'closed' from v where k = 'done'), 'false'::jsonb, 'a group learns whether its branch has closed');
select is((select array_agg(distinct f.value) from v, jsonb_each(j -> 'branches' -> 0) f where k = 'done' and f.key in ('sales', 'bills', 'discounts', 'voids', 'byMethod', 'cashDifference')),
          array['null'::jsonb], 'and no figure at all until the owner allows it');
select isnt((select j -> 'branches' -> 0 ->> 'sales' from v where k = 'dall'), null, 'a chat the owner picked for sales gets them');
select is(public.line_top_items((select id from v where k = 'one')), null, 'best sellers are sales too');
select is(public.line_top_items((select id from v where k = 'all')), '[]'::jsonb, 'and answered where allowed');
select pg_temp.logout();
select ok(not (select show_sales or show_cash from public.line_chats where id = (select id from v where k = 'one')), 'a new chat sees no sales');
select pg_temp.login('00000000-0000-0000-0000-0000000390a0');
insert into v (k, id) values ('cash', pg_temp.chat('เงินสด', null, null, false, true));
select ok(not (select show_cash from public.line_chats where id = (select id from v where k = 'cash')), 'cash alone cannot be switched on');
select public.remove_line_chat((select id from v where k = 'cash'));
select pg_temp.logout();
select pg_temp.server();

-- Sending.
insert into v (k, j) values ('take', public.take_line_reports(10));
select is((select j -> 0 ->> 'to' from v where k = 'take'), 'U' || repeat('0', 32), 'the server takes the message');
select is(jsonb_array_length(public.take_line_reports(10)), 0, 'and nobody takes it twice');
select public.finish_line_reports(jsonb_build_array(jsonb_build_object('id', (select j -> 0 ->> 'id' from v where k = 'take'), 'status', 'queued', 'error', 'http_500')));
select is(jsonb_array_length(public.take_line_reports(10)), 1, 'an unsent one is taken again');
select public.finish_line_reports(jsonb_build_array(jsonb_build_object('id', (select j -> 0 ->> 'id' from v where k = 'take'), 'status', 'sent')));
select is(jsonb_array_length(public.take_line_reports(10)), 0, 'a sent one is not');
select pg_temp.logout();

-- Round-ups at a set time.
update public.line_chats set daily_at = ((now() at time zone 'Asia/Bangkok') - interval '5 minutes')::time, linked_at = now() - interval '1 day' where id = (select id from v where k = 'all');
update public.line_chats set daily_at = ((now() at time zone 'Asia/Bangkok') + interval '5 minutes')::time, linked_at = now() - interval '2 days' where id = (select id from v where k = 'one');
select is(public.queue_daily_line_reports(), 1, 'a round-up is queued when its time has come');
select is(public.queue_daily_line_reports(), 0, 'once a day');
select is((select business_date from public.line_reports where kind = 'daily'),
          (select ((now() at time zone 'Asia/Bangkok') - interval '5 minutes')::date - case when daily_at < time '06:00' then 1 else 0 end
             from public.line_chats where id = (select id from v where k = 'all')), 'before six it is about the day before');
update public.line_reports set created_at = now() - interval '13 hours' where kind = 'daily';
select is(jsonb_array_length(public.take_line_reports(10)), 0, 'old news is not sent');

-- Leaving and removing.
select public.line_chat_left('00000000-0000-0000-0000-0000000390f0', pg_temp.g('1'));
select is((select line_id from public.line_chats where id = (select id from v where k = 'one')), null, 'a chat the bot left is forgotten');
select pg_temp.login('00000000-0000-0000-0000-0000000390a0');
select public.renew_line_code((select id from v where k = 'all'));
select is((select linked_at from public.line_chats where id = (select id from v where k = 'all')), null, 'a new code cuts the old chat off');
select public.remove_line_chat((select id from v where k = 'all'));
select is((select count(*) from public.line_chats), 2::bigint, 'the owner removes a chat');
select pg_temp.logout();
delete from public.tenants where id = '00000000-0000-0000-0000-0000000390f0';
select is((select count(*) from vault.secrets where name like '%00000000-0000-0000-0000-0000000390f0'), 0::bigint, 'a deleted shop leaves no secrets');

select * from finish();
rollback;
