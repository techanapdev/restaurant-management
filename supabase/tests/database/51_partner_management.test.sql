-- pgTAP: who manages partners and their teams, setup access the owner grants later, and a new owner link.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000510' || p)::uuid $$;
create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.live(p_user text, p_tenant text) returns int language sql security definer as $$
  select count(*)::int from public.support_grants where user_id = pg_temp.u(p_user) and tenant_id = pg_temp.u(p_tenant)
     and revoked_at is null and expires_at > now() $$;
create function pg_temp.owner_token(p_tenant text) returns uuid language sql security definer as $$
  select token from public.tenant_invitations where tenant_id = pg_temp.u(p_tenant) and role_key = 'owner' order by created_at desc limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
create temp table t (k text primary key, v jsonb);
grant all on t to authenticated, anon;

-- a0 admin, a1 our setup staff; partner e0: b0, b1; partner e1: c0; owners d0 (f0, e0's) and d1 (f1, ours);
-- f0 has a brand manager d2; f2 is e0's with no owner yet; 90 to 92 are accounts on no team
insert into auth.users (id, email) select pg_temp.u(x), x || '-51@shop.test'
  from unnest(array['a0','a1','b0','b1','c0','d0','d1','d2','d3','90','91','92']) x;
insert into public.platform_staff (user_id, role) values (pg_temp.u('a0'), 'admin'), (pg_temp.u('a1'), 'setup');
insert into public.partners (id, name) values (pg_temp.u('e0'), 'พาร์ตเนอร์ 51'), (pg_temp.u('e1'), 'พาร์ตเนอร์อื่น 51');
insert into public.partner_members (partner_id, user_id) values
  (pg_temp.u('e0'), pg_temp.u('b0')), (pg_temp.u('e0'), pg_temp.u('b1')), (pg_temp.u('e1'), pg_temp.u('c0'));
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by) values
  (pg_temp.u('f0'), 'ร้านพาร์ตเนอร์ 51', 'partner-51', 'growth', pg_temp.u('d0'), pg_temp.u('e0'), 'partner'),
  (pg_temp.u('f1'), 'ร้านเรา 51', 'ours-51', 'growth', pg_temp.u('d1'), null, 'platform'),
  (pg_temp.u('f2'), 'ร้านรอเจ้าของ 51', 'waiting-51', 'growth', null, pg_temp.u('e0'), 'partner');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.u('70'), pg_temp.u('f0'), 'หนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key) values (pg_temp.u('f0'), pg_temp.u('d2'), 'brand_manager');
insert into public.tenant_invitations (tenant_id, email, role_key, invited_by, setup_user_id)
values (pg_temp.u('f2'), 'wrong-51@shop.test', 'owner', pg_temp.u('b0'), pg_temp.u('b0'));

-- ---------------------------------------------------------------------------
-- 1. Partners and members: platform admins only
-- ---------------------------------------------------------------------------
-- Checked as privileges: in the local Postgres image, calling a function without the right to crashes the server.
select is((select array_agg(p.proname::text order by p.proname::text) from pg_proc p
            where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
              and p.proname in ('partner_list', 'partner_detail', 'create_partner', 'rename_partner', 'set_partner_active', 'add_partner_member',
                'invite_partner_member', 'revoke_partner_invitation', 'remove_partner_member', 'partner_invitation_preview', 'accept_partner_invitation',
                'grant_support_access', 'renew_support_access', 'revoke_support_access', 'support_access_list', 'support_access_options',
                'ask_support_access', 'decide_support_request', 'reissue_owner_invitation', 'my_setup_shops', 'accept_invitation')),
  array['partner_invitation_preview'], 'anon may only look at an invitation link');

create function pg_temp.refused_admin(p text) returns setof text language plpgsql as $$
begin
  perform pg_temp.login(p);
  return next throws_ok('select public.partner_list()', '42501', null, p || ': no partner list');
  return next throws_ok(format('select public.partner_detail(%L)', pg_temp.u('e0')), '42501', null, p || ': no partner detail');
  return next throws_ok('select public.create_partner(''x51'')', '42501', null, p || ': no creating');
  return next throws_ok(format('select public.rename_partner(%L, ''x51'')', pg_temp.u('e0')), '42501', null, p || ': no renaming');
  return next throws_ok(format('select public.set_partner_active(%L, false)', pg_temp.u('e0')), '42501', null, p || ': no suspending');
  return next throws_ok(format('select public.add_partner_member(%L, ''90-51@shop.test'')', pg_temp.u('e0')), '42501', null, p || ': no adding, and no word on the account');
  return next throws_ok(format('select public.add_partner_member(%L, ''nobody-51@shop.test'')', pg_temp.u('e0')), '42501', null, p || ': the same answer with no account');
  return next throws_ok(format('select public.invite_partner_member(%L, ''90-51@shop.test'')', pg_temp.u('e0')), '42501', null, p || ': no inviting');
  return next throws_ok(format('select public.remove_partner_member(%L, %L)', pg_temp.u('e0'), pg_temp.u('b1')), '42501', null, p || ': no removing');
  return next throws_ok(format('insert into public.partner_members values (%L, %L)', pg_temp.u('e0'), pg_temp.u(p)), '42501', null, p || ': no joining by hand');
  return next throws_ok('select * from public.partner_invitations', '42501', null, p || ': no reading invitations');
  perform pg_temp.logout();
end $$;
select pg_temp.refused_admin('b0'); -- a member
select pg_temp.refused_admin('a1'); -- our staff, not an admin
select pg_temp.refused_admin('d0'); -- an owner

select pg_temp.login('a0');
select throws_ok(format('insert into public.partner_members values (%L, %L)', pg_temp.u('e0'), pg_temp.u('91')), '42501', null, 'an admin goes through the functions too');
insert into t values ('new', to_jsonb(public.create_partner(' ทีมใหม่ 51 ')));
select throws_ok($$select public.create_partner('ทีมใหม่ 51')$$, 'PT409', null, 'one partner per name');
select throws_ok($$select public.create_partner('  ')$$, 'P0001', null, 'a name is needed');
select lives_ok($$select public.rename_partner((select (v #>> '{}')::uuid from t where k = 'new'), 'ทีมใหม่เอี่ยม 51')$$, 'renamed');
select is((select x ->> 'members' from jsonb_array_elements(public.partner_list()) x where x ->> 'name' = 'พาร์ตเนอร์ 51')
       || '/' || (select x ->> 'shops' from jsonb_array_elements(public.partner_list()) x where x ->> 'name' = 'พาร์ตเนอร์ 51'), '2/2', 'the list counts members and shops');
select is(jsonb_array_length(public.partner_detail(pg_temp.u('e0')) -> 'shops'), 2, 'the detail lists the shops');
select throws_ok(format('select public.add_partner_member(%L, ''nobody-51@shop.test'')', pg_temp.u('e0')), 'PT404', null, 'an admin is told there is no account');
select is(public.add_partner_member(pg_temp.u('e0'), ' 90-51@Shop.test '), pg_temp.u('90'), 'an existing account is added by email');
select throws_ok(format('select public.add_partner_member(%L, ''90-51@shop.test'')', pg_temp.u('e0')), 'PT409', null, 'once');

-- the invitation link
insert into t values ('old', public.invite_partner_member(pg_temp.u('e0'), '91-51@shop.test'));
insert into t values ('inv', public.invite_partner_member(pg_temp.u('e0'), '91-51@shop.test'));
select pg_temp.logout();
select ok(not exists (select 1 from public.partner_invitations where token_hash = (select v ->> 'token' from t where k = 'inv')), 'the token itself is not stored');
select ok(not exists (select 1 from public.audit_log where table_name = 'partner_invitations'
                       and position((select v ->> 'token' from t where k = 'inv') in new_data::text) > 0), 'nor logged');
set local role anon;
select is(public.partner_invitation_preview((select (v ->> 'token')::uuid from t where k = 'inv')) ->> 'status', 'open', 'the link says what it is for');
select is(public.partner_invitation_preview((select (v ->> 'token')::uuid from t where k = 'old')), null, 'the replaced link is gone');
reset role;
select pg_temp.login('92');
select throws_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'inv')), 'PT403', null, 'only the invited email');
select pg_temp.login('91');
select throws_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'old')), 'PT404', null, 'the replaced link does nothing');
select pg_temp.logout();
update public.partner_invitations set expires_at = now() - interval '1 second' where email = '91-51@shop.test';
select pg_temp.login('91');
select throws_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'inv')), 'PT404', null, 'nor an expired one');
select pg_temp.logout();
update public.partner_invitations set expires_at = now() + interval '1 day' where email = '91-51@shop.test';
update public.partners set active = false where id = pg_temp.u('e0');
select pg_temp.login('91');
select throws_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'inv')), 'PT404', null, 'nor while the partner is suspended');
select pg_temp.logout();
update public.partners set active = true where id = pg_temp.u('e0');
select pg_temp.login('91');
select lives_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'inv')), 'then they join');
select is((select count(*)::int from public.partners), 1, 'and see their partner');
select pg_temp.login('a0');
select public.remove_partner_member(pg_temp.u('e0'), pg_temp.u('91'));
select pg_temp.login('91');
select throws_ok(format('select public.accept_partner_invitation(%L)', (select v ->> 'token' from t where k = 'inv')), 'PT404', null, 'a removed member cannot use the link again');
select is((select count(*)::int from public.partners), 0, 'and sees nothing');

-- ---------------------------------------------------------------------------
-- 2. Setup access: asked for by the team, given by the owner
-- ---------------------------------------------------------------------------
create function pg_temp.refused_grant(p text) returns setof text language plpgsql as $$
begin
  perform pg_temp.login(p);
  return next throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('b0')), '42501', null, p || ': cannot grant');
  return next throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u(p)), '42501', null, p || ': nor to themselves');
  return next throws_ok(format('select public.support_access_options(%L)', pg_temp.u('f0')), '42501', null, p || ': nor see whom to');
  perform pg_temp.logout();
end $$;
select pg_temp.refused_grant('a0'); -- not even a platform admin
select pg_temp.refused_grant('b0'); -- a member
select pg_temp.refused_grant('c0'); -- another partner's
select pg_temp.refused_grant('d1'); -- another shop's owner
select pg_temp.refused_grant('d2'); -- the shop's brand manager

select pg_temp.login('c0');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f0')), 'PT404', null, 'another partner cannot ask');
select pg_temp.login('d2');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f0')), 'PT404', null, 'nor the shop''s manager');
select pg_temp.login('b0');
select throws_ok(format('select public.ask_support_access(%L, ''owner'', 7, ''x'')', pg_temp.u('f0')), 'P0001', null, 'not as owner');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 31, ''x'')', pg_temp.u('f0')), 'P0001', null, 'not over 30 days');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, '' '')', pg_temp.u('f0')), 'P0001', null, 'not without a reason');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f2')), 'P0001', null, 'not before there is an owner');
insert into t values ('ask', to_jsonb(public.ask_support_access(pg_temp.u('f0'), 'brand_manager', 7, 'เพิ่มเมนูใหม่')));
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f0')), 'PT409', null, 'one request at a time');
select is((select count(*)::int from public.my_access() where tenant_id = pg_temp.u('f0')), 0, 'asking opens nothing');
select throws_ok(format('select public.decide_support_request(%L, true)', (select v #>> '{}' from t where k = 'ask')), 'PT404', null, 'the asker cannot approve');
select throws_ok(format('update public.support_access_requests set status = ''approved''', 1), '42501', null, 'nor write it');
select throws_ok(format('insert into public.support_grants (tenant_id, user_id, role_key, reason, expires_at) values (%L, %L, ''brand_manager'', ''x'', now() + interval ''1 day'')', pg_temp.u('f0'), pg_temp.u('b0')), '42501', null, 'nor insert a grant');
select pg_temp.login('d2');
select throws_ok(format('select public.decide_support_request(%L, true)', (select v #>> '{}' from t where k = 'ask')), 'PT404', null, 'nor the brand manager');
select is((select count(*)::int from public.support_access_requests), 0, 'who does not see it');
select pg_temp.login('a0');
select throws_ok(format('select public.decide_support_request(%L, true)', (select v #>> '{}' from t where k = 'ask')), 'PT404', null, 'nor an admin');
select pg_temp.login('c0');
select is((select count(*)::int from public.support_access_requests), 0, 'another partner does not see it');
select pg_temp.login('d0');
select is((select count(*)::int from public.notifications where kind = 'support.request'), 1, 'the owner is told');
select is(jsonb_array_length(public.support_access_options(pg_temp.u('f0')) -> 'requests'), 1, 'and sees the request');
select is((select jsonb_agg(x ->> 'userId' order by x ->> 'userId') from jsonb_array_elements(public.support_access_options(pg_temp.u('f0')) -> 'people') x),
  jsonb_build_array(pg_temp.u('90'), pg_temp.u('b0'), pg_temp.u('b1')), 'the partner''s team, nobody else');
insert into t values ('g', to_jsonb(public.decide_support_request((select (v #>> '{}')::uuid from t where k = 'ask'), true, 1)));
select ok((select expires_at = now() + interval '1 day' and role_key = 'brand_manager' and granted_by = pg_temp.u('d0')
             from public.support_grants where id = (select (v #>> '{}')::uuid from t where k = 'g')), 'the owner approves, for fewer days');
select throws_ok(format('select public.decide_support_request(%L, true)', (select v #>> '{}' from t where k = 'ask')), 'PT409', null, 'once');
select pg_temp.login('b0');
select is((select role_key from public.my_access() where tenant_id = pg_temp.u('f0')), 'brand_manager', 'now the member can work');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('b1')), '42501', null, 'but not let a colleague in');
select throws_ok(format('select public.renew_support_access(%L, 30)', (select v #>> '{}' from t where k = 'g')), 'PT404', null, 'nor extend it');

-- borrowed access cannot turn itself into a staff role
select throws_ok(format('insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, created_by) values (%L, %L, ''area_manager'', %L, %L)',
  pg_temp.u('f0'), pg_temp.u('b0'), pg_temp.u('70'), pg_temp.u('d0')), 'PT403', null, 'no staff role for oneself, whoever it claims gave it');
select throws_ok(format('insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values (%L, %L, ''cashier'', %L)',
  pg_temp.u('f0'), pg_temp.u('b1'), pg_temp.u('70')), 'PT403', null, 'nor for a colleague');
insert into t values ('self', public.invite_staff(pg_temp.u('f0'), 'b0-51@shop.test', 'area_manager', pg_temp.u('70')));
select throws_ok(format('select public.accept_invitation(%L)', (select v ->> 'token' from t where k = 'self')), 'PT403', null, 'nor by inviting oneself');
select lives_ok(format('insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values (%L, %L, ''cashier'', %L)',
  pg_temp.u('f0'), pg_temp.u('d3'), pg_temp.u('70')), 'setting up the shop''s own staff still works');

select pg_temp.logout();
insert into public.role_assignments (id, tenant_id, user_id, role_key, branch_id, ends_at) values (pg_temp.u('80'), pg_temp.u('f0'), pg_temp.u('b0'), 'waiter', pg_temp.u('70'), now() + interval '1 hour');
select pg_temp.login('b0');
select throws_ok(format('update public.role_assignments set ends_at = null where id = %L', pg_temp.u('80')), 'PT403', null, 'nor by stretching a short job they were given');
select lives_ok(format('update public.role_assignments set ends_at = now() where id = %L', pg_temp.u('80')), 'ending it early is fine');

-- the owner's page
select pg_temp.login('d0');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('c0')), 'P0001', null, 'not to another partner''s member');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('d0')), 'PT403', null, 'not to oneself');
select throws_ok(format('select public.grant_support_access(%L, %L, ''owner'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('b1')), 'P0001', null, 'not as owner');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''31 days'', ''x'')', pg_temp.u('f0'), pg_temp.u('b1')), 'P0001', null, 'not over 30 days');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', '''')', pg_temp.u('f0'), pg_temp.u('b1')), 'P0001', null, 'not without a reason');
select throws_ok(format('select public.renew_support_access(%L, 31)', (select v #>> '{}' from t where k = 'g')), 'P0001', null, 'no extending past 30 days');
select lives_ok(format('select public.renew_support_access(%L, 7)', (select v #>> '{}' from t where k = 'g')), 'the owner extends it');
select is(pg_temp.live('b0', 'f0'), 1, 'leaving one live access');
select lives_ok(format('select public.grant_support_access(%L, %L, ''branch_manager'', now() + interval ''30 days'', ''จัดผังร้าน'')', pg_temp.u('f0'), pg_temp.u('b1')), 'the owner lets another member in');
select lives_ok(format('select public.grant_support_access(%L, %L, ''branch_manager'', now() + interval ''1 day'', ''สั้นลง'')', pg_temp.u('f0'), pg_temp.u('b1')), 'and changes their mind');
select is(pg_temp.live('b1', 'f0'), 1, 'the new one replaces the old');
select is((select count(*)::int from public.support_access_list(pg_temp.u('f0')) where active and organisation = 'พาร์ตเนอร์ 51'), 2, 'both are listed as active');
select pg_temp.login('d1');
select is((select jsonb_agg(x ->> 'userId') @> jsonb_build_array(pg_temp.u('a1')) from jsonb_array_elements(public.support_access_options(pg_temp.u('f1')) -> 'people') x), true, 'a shop with no partner picks from our team');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f1'), pg_temp.u('b0')), 'P0001', null, 'and not from a partner');

-- declining
select pg_temp.login('90');
insert into t values ('ask2', to_jsonb(public.ask_support_access(pg_temp.u('f0'), 'brand_manager', 30, 'ขอเข้าไปดู')));
select pg_temp.login('d0');
select is(public.decide_support_request((select (v #>> '{}')::uuid from t where k = 'ask2'), false), null, 'the owner declines');
select is(pg_temp.live('90', 'f0'), 0, 'and nothing opens');
select pg_temp.login('90');
select is((select access_request from public.my_setup_shops() where tenant_id = pg_temp.u('f0')), 'declined', 'the asker sees the answer');
do $$ begin for i in 1..4 loop
  perform public.ask_support_access(pg_temp.u('f0'), 'brand_manager', 1, 'อีกครั้ง');
  perform pg_temp.logout();
  update public.support_access_requests set status = 'declined' where user_id = pg_temp.u('90');
  perform pg_temp.login('90');
end loop; end $$;
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 1, ''x'')', pg_temp.u('f0')), 'PT429', null, 'five requests a day');

-- ---------------------------------------------------------------------------
-- Leaving the team ends it all at once
-- ---------------------------------------------------------------------------
select pg_temp.logout();
insert into public.support_access_requests (tenant_id, user_id, role_key, days, reason) values (pg_temp.u('f0'), pg_temp.u('b0'), 'brand_manager', 7, 'x');
select pg_temp.login('a0');
select lives_ok(format('select public.remove_partner_member(%L, %L)', pg_temp.u('e0'), pg_temp.u('b0')), 'an admin removes a member');
select is(pg_temp.live('b0', 'f0'), 0, 'their access is revoked');
select is(pg_temp.live('b1', 'f0'), 1, 'a colleague''s is not');
select pg_temp.login('b0');
select is((select count(*)::int from public.my_access()), 0, 'the removed member has no access');
select is((select count(*)::int from public.tenants) + (select count(*)::int from public.branches) + (select count(*)::int from public.my_setup_shops()), 0, 'and sees no shop, not even one they opened');
select is((select string_agg(status, ',' order by status) from public.support_access_requests where user_id = pg_temp.u('b0')), 'approved,cancelled', 'their open request is closed');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f0')), 'PT404', null, 'they cannot ask');
select throws_ok(format('select public.reissue_owner_invitation(%L)', pg_temp.u('f2')), 'PT404', null, 'nor make an owner link');
select throws_ok(format('select public.accept_invitation(%L)', (select v ->> 'token' from t where k = 'self')), 'PT403', null, 'nor use the staff link they sent themselves');
select throws_ok($$select public.request_list()$$, '42501', null, 'nor read requests');
select pg_temp.logout();
insert into public.support_grants (tenant_id, user_id, role_key, reason, expires_at) values (pg_temp.u('f0'), pg_temp.u('b0'), 'brand_manager', 'raced', now() + interval '1 day');
select pg_temp.login('b0');
select is((select count(*)::int from public.my_access()), 0, 'a grant given in the same moment opens nothing');
select pg_temp.login('d0');
select throws_ok(format('select public.grant_support_access(%L, %L, ''brand_manager'', now() + interval ''1 day'', ''x'')', pg_temp.u('f0'), pg_temp.u('b0')), 'P0001', null, 'the owner cannot let them back in');

-- suspending the partner
select pg_temp.login('a0');
select lives_ok(format('select public.set_partner_active(%L, false)', pg_temp.u('e0')), 'an admin suspends the partner');
select is(pg_temp.live('b1', 'f0'), 0, 'every member''s access is revoked');
select pg_temp.login('b1');
select is((select count(*)::int from public.my_access()) + (select count(*)::int from public.my_setup_shops()) + (select count(*)::int from public.tenants), 0, 'members see nothing');
select throws_ok(format('select public.ask_support_access(%L, ''brand_manager'', 7, ''x'')', pg_temp.u('f0')), 'PT404', null, 'cannot ask');
select throws_ok(format('select public.reissue_owner_invitation(%L)', pg_temp.u('f2')), 'PT404', null, 'cannot make an owner link');
select throws_ok(format('select public.create_tenant(''x'', ''x-51'', ''starter'', ''x-51@shop.test'', ''cafe'', ''x'', %L)', pg_temp.u('e0')), '42501', null, 'cannot open a shop');
select pg_temp.login('d0');
select is((select status::text || managed_by from public.tenants where id = pg_temp.u('f0')), 'trialpartner', 'the shop is untouched');
select is((select count(*)::int from public.my_access() where tenant_id = pg_temp.u('f0')), 1, 'and its owner works on');
select is((select jsonb_agg(x ->> 'userId') @> jsonb_build_array(pg_temp.u('a1')) from jsonb_array_elements(public.support_access_options(pg_temp.u('f0')) -> 'people') x), true, 'our team can help meanwhile');
select pg_temp.login('a0');
select public.set_partner_active(pg_temp.u('e0'), true);
select is(pg_temp.live('b1', 'f0'), 0, 'reactivating does not bring old access back');

-- ---------------------------------------------------------------------------
-- 3. A new owner link
-- ---------------------------------------------------------------------------
insert into t values ('t0', to_jsonb(pg_temp.owner_token('f2')));
create function pg_temp.refused_link(p text) returns text language plpgsql as $$
begin
  perform pg_temp.login(p);
  return throws_ok(format('select public.reissue_owner_invitation(%L, ''evil-51@shop.test'')', pg_temp.u('f2')), 'PT404', null, p || ': no owner link for this shop');
end $$;
select pg_temp.refused_link('c0'); -- another partner's
select pg_temp.refused_link('a1'); -- our staff, not an admin
select pg_temp.refused_link('d0'); -- an owner elsewhere

select pg_temp.login('b1');
select is((select invitation_status || can_reissue from public.my_setup_shops() where tenant_id = pg_temp.u('f2')), 'opentrue', 'a colleague sees the shop waiting');
select throws_ok(format('select public.reissue_owner_invitation(%L, ''b1-51@shop.test'')', pg_temp.u('f2')), 'P0001', null, 'the owner cannot be someone on the partner''s team');
select throws_ok(format('select public.reissue_owner_invitation(%L, ''not-an-email'')', pg_temp.u('f2')), 'P0001', null, 'the email is checked');
insert into t values ('t1', public.reissue_owner_invitation(pg_temp.u('f2'), '92-51@Shop.test'));
select is(public.invitation_preview((select (v #>> '{}')::uuid from t where k = 't0')), null, 'the old link is dead at once');
select is(public.invitation_preview((select (v ->> 'token')::uuid from t where k = 't1')) #>> '{setupTeam,name}', 'b1-51', 'the contact is who sent it: the first one left the team');
insert into t values ('t2', public.reissue_owner_invitation(pg_temp.u('f2')));
select is((select v ->> 'email' from t where k = 't2'), '92-51@shop.test', 'without a new email it keeps the last');
select pg_temp.logout();
update public.tenant_invitations set expires_at = now() - interval '1 second' where tenant_id = pg_temp.u('f2');
select pg_temp.login('92');
select throws_ok(format('select public.accept_invitation(%L)', (select v ->> 'token' from t where k = 't2')), 'PT404', null, 'an expired link does nothing');
select throws_ok(format('select public.accept_invitation(%L)', (select v ->> 'token' from t where k = 't1')), 'PT404', null, 'nor a replaced one');
select pg_temp.login('a0');
select is((select invitation_status from public.my_setup_shops() where tenant_id = pg_temp.u('f2')), 'expired', 'an admin sees it expired');
insert into t values ('t3', public.reissue_owner_invitation(pg_temp.u('f2')));
select pg_temp.login('b1');
select lives_ok(format('select public.reissue_owner_invitation(%L)', pg_temp.u('f2')), 'fourth and');
insert into t values ('t5', public.reissue_owner_invitation(pg_temp.u('f2')));
select throws_ok(format('select public.reissue_owner_invitation(%L)', pg_temp.u('f2')), 'PT429', null, 'five links an hour');
select pg_temp.logout();
delete from app.rate_limit_hits where bucket = 'owner_invite';
select pg_temp.login('91');
select throws_ok(format('select public.accept_invitation(%L, true)', (select v ->> 'token' from t where k = 't5')), '42501', null, 'only the invited email');
select pg_temp.login('92');
select lives_ok(format('insert into t values (''acc'', public.accept_invitation(%L, true))', (select v ->> 'token' from t where k = 't5')), 'the owner accepts the last link');
select throws_ok(format('select public.accept_invitation(%L)', (select v ->> 'token' from t where k = 't5')), 'PT404', null, 'once');
select is(pg_temp.live('b1', 'f2'), 1, 'consent goes to the contact named on the link');
select pg_temp.login('b1');
select throws_ok(format('select public.reissue_owner_invitation(%L, ''evil-51@shop.test'')', pg_temp.u('f2')), 'PT409', null, 'no new link once there is an owner');
select is((select invitation_status || can_reissue || coalesce(invitation_token::text, '-') from public.my_setup_shops() where tenant_id = pg_temp.u('f2')), 'acceptedfalse-', 'the list says accepted');
select pg_temp.login('a0');
select throws_ok(format('select public.reissue_owner_invitation(%L)', pg_temp.u('f0')), 'PT409', null, 'nor for a shop that never had an invitation but has an owner');
select pg_temp.logout();
-- a second owner link that was somehow left behind
insert into public.tenant_invitations (tenant_id, email, role_key) values (pg_temp.u('f2'), '91-51@shop.test', 'owner');
insert into t select 'left', to_jsonb(token) from public.tenant_invitations where tenant_id = pg_temp.u('f2') and email = '91-51@shop.test';
insert into public.tenants (id, name, slug, plan_key, sold_by_partner_id, managed_by) values (pg_temp.u('f3'), 'ร้านยึด 51', 'own-51', 'starter', pg_temp.u('e0'), 'partner');
insert into public.tenant_invitations (tenant_id, email, role_key) values (pg_temp.u('f3'), 'b1-51@shop.test', 'owner');
insert into t select 'own', to_jsonb(token) from public.tenant_invitations where tenant_id = pg_temp.u('f3');
select pg_temp.login('91');
select throws_ok(format('select public.accept_invitation(%L)', (select v #>> '{}' from t where k = 'left')), 'PT409', null, 'cannot take a shop from its owner');
select pg_temp.login('b1');
select throws_ok(format('select public.accept_invitation(%L, true)', (select v #>> '{}' from t where k = 'own')), 'PT403', null, 'a member cannot become owner and consent to themselves');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- The log
-- ---------------------------------------------------------------------------
select ok(exists (select 1 from public.audit_log where table_name = 'partners' and action = 'insert' and actor_user_id = pg_temp.u('a0')), 'logged: partner created');
select ok(exists (select 1 from public.audit_log where table_name = 'partners' and action = 'update' and old_data ->> 'active' = 'true' and new_data ->> 'active' = 'false' and actor_user_id = pg_temp.u('a0')), 'logged: suspended');
select ok(exists (select 1 from public.audit_log where table_name = 'partner_members' and action = 'delete' and old_data ->> 'user_id' = pg_temp.u('b0')::text and actor_user_id = pg_temp.u('a0')), 'logged: member removed');
select ok(exists (select 1 from public.audit_log where table_name = 'partner_invitations' and action = 'insert'), 'logged: invited');
select ok(exists (select 1 from public.audit_log where table_name = 'support_grants' and action = 'update' and new_data ->> 'revoked_by' = pg_temp.u('a0')::text and tenant_id = pg_temp.u('f0')), 'logged in the shop: access ended');
select ok(exists (select 1 from public.audit_log where table_name = 'support_access_requests' and new_data ->> 'status' = 'approved' and actor_user_id = pg_temp.u('d0')), 'logged: request approved');
select ok(exists (select 1 from public.audit_log where table_name = 'tenant_invitations' and action = 'update' and new_data ->> 'email' = '92-51@shop.test' and actor_user_id = pg_temp.u('b1')), 'logged: owner link made again');

select * from finish();
rollback;
