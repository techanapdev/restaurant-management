-- pgTAP: the setup team creates a shop and invites the owner; it gets access
-- only when the owner consents on accepting (30 days), and the owner can see,
-- renew and revoke that access.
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
  ('00000000-0000-0000-0000-00000000005a', 'setup@platform.test'),
  ('00000000-0000-0000-0000-00000000005b', 'partner-sales@reseller.test'),
  ('00000000-0000-0000-0000-00000000005c', 'new-owner@shop.test'),
  ('00000000-0000-0000-0000-00000000005d', 'someone-else@shop.test'),
  ('00000000-0000-0000-0000-00000000005e', 'owner-two@shop.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-00000000005a', 'setup');
insert into public.partners (id, name) values ('00000000-0000-0000-0000-0000000005f1', 'ทีมขายทดสอบ');
insert into public.partner_members (partner_id, user_id)
values ('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-00000000005b');

create temp table t (k text primary key, v jsonb);
grant all on t to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Creating shops
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000005a');
select lives_ok($$
  insert into t values ('shop', public.create_tenant('ร้านทดสอบ', 'consent-shop', 'starter', 'New-Owner@shop.test', 'cafe'))
$$, 'our setup staff create a shop and its owner invitation');
select isnt((select v->>'invitationToken' from t where k = 'shop'), null, 'the creator gets the invitation token');
select is((select count(*)::int from public.my_access() where tenant_id = (select (v->>'tenantId')::uuid from t where k = 'shop')),
  0, 'before the owner consents, the setup team has no access to the shop');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000005d');
select throws_ok($$ select public.create_tenant('x', 'not-allowed', 'starter', 'a@b.co') $$,
  '42501', null, 'someone outside the setup team cannot create shops');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000005b');
select lives_ok($$
  insert into t values ('partner-shop', public.create_tenant('ร้านพาร์ตเนอร์', 'partner-shop', 'starter',
    'owner-two@shop.test', 'shabu', 'สาขาแรก', '00000000-0000-0000-0000-0000000005f1'))
$$, 'a partner member creates a shop for their partner');
select is((select managed_by::text from public.tenants where slug = 'partner-shop'), 'partner',
  'the partner manages it');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- The invitation link
-- ---------------------------------------------------------------------------
set local role anon;
select is(
  (select public.invitation_preview((select (v->>'invitationToken')::uuid from t where k = 'shop')) #>> '{setupTeam,days}'),
  '30', 'the link says who will set up the shop and for how long, before signing in');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000005d');
select throws_ok(
  format('select public.accept_invitation(%L, true)', (select v->>'invitationToken' from t where k = 'shop')),
  '42501', null, 'only the invited email can accept');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000005c');
select lives_ok(
  format('insert into t values (''accepted'', public.accept_invitation(%L, true))',
         (select v->>'invitationToken' from t where k = 'shop')),
  'the owner accepts and consents to the setup team');
select is((select owner_user_id from public.tenants where slug = 'consent-shop'),
  '00000000-0000-0000-0000-00000000005c'::uuid, 'they are now the owner');
select throws_ok(
  format('select public.accept_invitation(%L, true)', (select v->>'invitationToken' from t where k = 'shop')),
  'PT404', null, 'an invitation is used once');
select pg_temp.logout();

select ok(
  (select expires_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 minute'
          and user_id = '00000000-0000-0000-0000-00000000005a' and invitation_id is not null
     from public.support_grants where id = (select (v->>'supportGrantId')::uuid from t where k = 'accepted')),
  'consent gives the setup contact 30 days, linked to the invitation');

select pg_temp.login('00000000-0000-0000-0000-00000000005a');
select is((select role_key from public.my_access() where tenant_id = (select (v->>'tenantId')::uuid from t where k = 'shop')),
  'brand_manager', 'with consent, the setup team works in the shop as brand manager');
select is((select invitation_status from public.my_setup_shops() where tenant_name = 'ร้านทดสอบ'), 'accepted',
  'the setup team sees that the owner accepted');
select throws_ok(
  format('select * from public.support_access_list(%L)', (select v->>'tenantId' from t where k = 'shop')),
  '42501', null, 'the setup team cannot manage its own access');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- The owner sees and renews it; partners cannot grant themselves access
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000005c');
select is(
  (select count(*)::int from public.support_access_list((select (v->>'tenantId')::uuid from t where k = 'shop'))
    where active and via_consent and renewable),
  1, 'the owner sees one active, renewable access from their consent');
select lives_ok(
  format('insert into t values (''renewed'', to_jsonb(public.renew_support_access(%L)))',
         (select v->>'supportGrantId' from t where k = 'accepted')),
  'the owner renews it for another 30 days');
select throws_ok(
  format('select public.renew_support_access(%L)', (select v->>'supportGrantId' from t where k = 'accepted')),
  'PT409', null, 'the same access is renewed only once');
select is(
  (select count(*)::int from public.support_access_list((select (v->>'tenantId')::uuid from t where k = 'shop')) where active),
  1, 'after renewing, exactly one access is active');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000005b');
select throws_ok(
  format($$ select public.grant_support_access(%L, '00000000-0000-0000-0000-00000000005b', 'brand_manager',
            now() + interval '1 day', 'self') $$, (select v->>'tenantId' from t where k = 'partner-shop')),
  '42501', null, 'a partner cannot grant themselves access without the owner');
select pg_temp.logout();

select * from finish();
rollback;
