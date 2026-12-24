-- pgTAP: AI apps connected by signing in.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);
create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select ('73000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.h(t text) returns text language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;
create function pg_temp.allow(shop text, branch text, code text) returns uuid language sql as $$
  select public.allow_ai_app(pg_temp.k(shop), case when branch <> '' then pg_temp.k(branch) end, 'https://ai.test/client.json', 'AI', '{shop.read}', 'https://ai.test/cb', repeat('c', 43), pg_temp.h(code)) $$;
create function pg_temp.trade(code text, a text, client text default 'https://ai.test/client.json', uri text default 'https://ai.test/cb', ch text default repeat('c', 43)) returns text[] language sql as $$
  select public.exchange_ai_code(pg_temp.h(code), client, uri, ch, pg_temp.h('access-' || a), pg_temp.h('refresh-' || a)) $$;
create function pg_temp.renew(old text, new text, client text default 'https://ai.test/client.json') returns text[] language sql as $$
  select public.refresh_ai_token(pg_temp.h('refresh-' || old), client, pg_temp.h('access-' || new), pg_temp.h('refresh-' || new)) $$;

insert into auth.users (id, email, aud, role) values
  (pg_temp.k('01'), 'owner73@test.local', 'authenticated', 'authenticated'), (pg_temp.k('02'), 'brand73@test.local', 'authenticated', 'authenticated'), (pg_temp.k('03'), 'other73@test.local', 'authenticated', 'authenticated');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  (pg_temp.k('a1'), 'ร้าน 73', 'shop-73', 'growth', pg_temp.k('01'), 'active'), (pg_temp.k('a2'), 'ร้านอื่น 73', 'shop-73b', 'growth', pg_temp.k('03'), 'active');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.k('b1'), pg_temp.k('a1'), 'หนึ่ง', 'ONE'), (pg_temp.k('b2'), pg_temp.k('a1'), 'สอง', 'TWO'), (pg_temp.k('b9'), pg_temp.k('a2'), 'อื่น', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, kind) values (pg_temp.k('a1'), pg_temp.k('02'), 'brand_manager', 'permanent');

select pg_temp.login(pg_temp.k('02'));
select throws_ok($$ select pg_temp.allow('a1', '', 'x') $$, 'PT403', null, 'only the owner can allow an app');
select throws_ok(format('select public.connected_ai_apps(%L)', pg_temp.k('a1')), 'PT403', null, 'or see them');
reset role;
select pg_temp.login(pg_temp.k('01'));
select throws_ok($$ select pg_temp.allow('a2', '', 'x') $$, 'PT403', null, 'not for another shop');
select throws_ok($$ select pg_temp.allow('a1', 'b9', 'x') $$, 'PT404', null, 'nor its branch');
select lives_ok($$ select pg_temp.allow('a1', 'b1', 'one') $$, 'the owner allows one for a branch');
select throws_ok(format('select public.exchange_ai_code(%L, %L, %L, %L, %L, %L)', '', '', '', '', '', ''), '42501', null, 'signed-in people can''t trade codes');
reset role;

select is(pg_temp.trade('one', '1', 'https://evil.test/client.json'), null, 'another app can''t trade the code');
select is(pg_temp.trade('one', '1', ch => repeat('d', 43)), null, 'nor without the verifier');
select is(pg_temp.trade('one', '1', uri => 'https://evil.test/cb'), null, 'nor for another address');
select is(pg_temp.trade('one', '1'), '{shop.read}', 'the app trades it');
select is(jsonb_array_length(public.api_shop(pg_temp.h('access-1')) -> 'branches'), 1, 'and reads its branch');
select throws_ok($$ select public.api_shop(pg_temp.h('refresh-1')) $$, 'PT401', null, 'a refresh token reads nothing');
select is(pg_temp.renew('1', '2', 'https://evil.test/client.json'), null, 'another app can''t renew');
select is(pg_temp.renew('1', '2'), '{shop.read}', 'the app renews');
select is(pg_temp.renew('1', '3'), '{shop.read}', 'and may repeat it at once');
select lives_ok($$ select public.api_shop(pg_temp.h('access-2')) $$, 'the new token works');
update public.ai_tokens set expires_at = now() - interval '1 second' where token_hash = pg_temp.h('access-2');
select throws_ok($$ select public.api_shop(pg_temp.h('access-2')) $$, 'PT401', null, 'until it expires');
update public.ai_tokens set replaced_at = now() - interval '2 minutes' where token_hash = pg_temp.h('refresh-1');
select is(pg_temp.renew('1', '4'), null, 'a used refresh token coming back later is refused');
select throws_ok($$ select public.api_shop(pg_temp.h('access-3')) $$, 'PT401', null, 'and ends the connection');

select pg_temp.login(pg_temp.k('01'));
select pg_temp.allow('a1', '', 'two');
reset role;
select pg_temp.trade('two', '5');
select is(pg_temp.trade('two', '6'), null, 'a code works once');
select throws_ok($$ select public.api_shop(pg_temp.h('access-5')) $$, 'PT401', null, 'a second try ends the connection');
select pg_temp.login(pg_temp.k('01'));
select pg_temp.allow('a1', '', 'three');
reset role;
update public.ai_codes set expires_at = now() where code_hash = pg_temp.h('three');
select is(pg_temp.trade('three', '7'), null, 'a code lasts 5 minutes');
select pg_temp.login(pg_temp.k('01'));
select pg_temp.allow('a1', '', 'four');
reset role;
select pg_temp.trade('four', '8');
select pg_temp.login(pg_temp.k('01'));
select is(jsonb_array_length(public.connected_ai_apps(pg_temp.k('a1'))), 1, 'the owner sees the live one');
reset role;
update public.tenants set status = 'suspended' where id = pg_temp.k('a1');
select throws_ok($$ select public.api_shop(pg_temp.h('access-8')) $$, 'PT401', null, 'a suspended shop is closed to it');
update public.tenants set status = 'active' where id = pg_temp.k('a1');
update public.role_assignments set starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where tenant_id = pg_temp.k('a1') and user_id = pg_temp.k('01');
select throws_ok($$ select public.api_shop(pg_temp.h('access-8')) $$, 'PT401', null, 'so is one whose owner left');
update public.role_assignments set ends_at = null where tenant_id = pg_temp.k('a1') and user_id = pg_temp.k('01');
select pg_temp.login(pg_temp.k('01'));
select public.disconnect_ai_app((public.connected_ai_apps(pg_temp.k('a1')) -> 0 ->> 'id')::uuid);
select is(public.connected_ai_apps(pg_temp.k('a1')), '[]'::jsonb, 'the owner disconnects it');
reset role;
select throws_ok($$ select public.api_shop(pg_temp.h('access-8')) $$, 'PT401', null, 'and it stops at once');
select is(pg_temp.renew('8', '9'), null, 'for good');
select * from finish();
rollback;
