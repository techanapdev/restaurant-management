-- pgTAP: self sign-up. A confirmed user starts one trial shop and becomes its owner;
-- unconfirmed, anonymous and repeat callers are refused.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000f1', 'owner@trial.test', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'unconfirmed@trial.test', null),
  ('00000000-0000-0000-0000-0000000000f3', 'admin@trial.test', now());
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-0000000000f3', 'admin');

select ok(not has_function_privilege('anon', 'public.start_trial(text, public.business_type, text, text)', 'execute'),
  'anon cannot start a trial');

select pg_temp.login('00000000-0000-0000-0000-0000000000f2');
select throws_ok($$ select public.start_trial('ร้าน', 'cafe', 'starter') $$,
  'P0001', 'ยืนยันอีเมลก่อน แล้วค่อยเปิดร้าน', 'an unconfirmed email cannot start a trial');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000f1');
select throws_ok($$ select public.start_trial('ร้าน', 'cafe', 'nope') $$, 'P0001', 'ไม่พบแพ็กเกจนี้', 'an unknown plan is refused');
select throws_ok($$ select public.start_trial('   ', 'cafe', 'starter') $$, 'P0001', null, 'a blank shop name is refused');
select lives_ok($$ select public.start_trial(' ร้านกาแฟทดลอง ', 'cafe', 'growth', 'สาขาแรก') $$, 'a confirmed user starts a trial');
select is((select name || '|' || status || '|' || plan_key || '|' || self_signup from public.tenants
            where owner_user_id = '00000000-0000-0000-0000-0000000000f1'),
  'ร้านกาแฟทดลอง|trial|growth|true', 'the shop is a self-signup trial on the chosen plan');
select ok((select trial_ends_at between now() + interval '13 days 23 hours' and now() + interval '14 days 1 minute'
             from public.tenants where owner_user_id = '00000000-0000-0000-0000-0000000000f1'),
  'the trial ends in 14 days');
select is((select count(*)::int from public.role_assignments
            where user_id = '00000000-0000-0000-0000-0000000000f1' and role_key = 'owner' and ends_at is null), 1,
  'the caller is the owner');
select is((select count(*)::int from public.branches b join public.tenants t on t.id = b.tenant_id
            where t.owner_user_id = '00000000-0000-0000-0000-0000000000f1' and b.name = 'สาขาแรก'), 1,
  'the first branch is created');
select throws_ok($$ select public.start_trial('ร้านที่สอง', 'cafe', 'starter') $$,
  'P0001', null, 'one self-service trial per account');
reset role;

select is((select count(*)::int from public.notifications where kind = 'trial_started'
            and user_id = '00000000-0000-0000-0000-0000000000f3'), 1, 'platform admins are told');

select * from finish();
rollback;
