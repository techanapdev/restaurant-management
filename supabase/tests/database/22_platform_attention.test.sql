-- pgTAP: platform_attention lists what the platform admin has to act on, and only to admins.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@pa.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'setup@pa.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'owner@pa.test');
insert into public.platform_staff (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin'),
  ('00000000-0000-0000-0000-0000000000a2', 'setup');

-- Not open yet, owner never joined, invitation already expired.
insert into public.tenants (id, name, slug, plan_key, status)
values ('a0000000-0000-0000-0000-000000000001', 'Waiting', 'pa-waiting', 'growth', 'trial');
insert into public.tenant_invitations (tenant_id, email, role_key, expires_at)
values ('a0000000-0000-0000-0000-000000000001', 'new-owner@pa.test', 'owner', now() - interval '1 day');

insert into public.partners (id, name, commission_rate)
values ('c0000000-0000-0000-0000-000000000001', 'Reseller', 0.2);

-- Open shop: busy last week, quiet this week; its bridge went silent and a print failed.
insert into public.tenants (id, name, slug, plan_key, status, owner_user_id, opened_at)
values ('a0000000-0000-0000-0000-000000000002', 'Quiet', 'pa-quiet', 'growth', 'active',
        '00000000-0000-0000-0000-0000000000a3', now() - interval '30 days');
update public.tenants set sold_by_partner_id = 'c0000000-0000-0000-0000-000000000001'
 where id = 'a0000000-0000-0000-0000-000000000002';
insert into public.branches (id, tenant_id, name, code)
values ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'Main', 'M');
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at, created_at)
select gen_random_uuid(), 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002',
       'takeaway', now() - interval '10 days', now() - interval '10 days'
  from generate_series(1, 20);
insert into public.orders (id, tenant_id, branch_id, channel, client_created_at, created_at)
values (gen_random_uuid(), 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002',
        'takeaway', now() - interval '1 day', now() - interval '1 day');
insert into public.print_bridges (tenant_id, branch_id, name, token_hash, last_seen_at)
values ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'Kitchen', repeat('a', 64), now() - interval '1 hour');
insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, status, error)
values ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'receipt', '{}', '{}', 'failed', 'paper out');
insert into public.bills (id, tenant_id, branch_id, status, total, closed_at)
values (gen_random_uuid(), 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'paid', 480, now());

-- Setup-team access live now.
insert into public.support_grants (tenant_id, user_id, role_key, reason, expires_at)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'owner', 'set up menu', now() + interval '5 days');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.platform_attention() $$, '42501', null, 'setup staff cannot read the attention lists');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.platform_attention() $$, '42501', null, 'a shop owner cannot read them');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
create temp table a as select public.platform_attention() as j;
reset role;

select ok(exists (select 1 from a, jsonb_array_elements(j -> 'setup') s
                   where s ->> 'slug' = 'pa-waiting' and not (s ->> 'owner_joined')::boolean
                     and (s ->> 'invite_expires_at')::timestamptz < now()),
  'a shop not open yet is listed with its expired invitation');
select ok(not exists (select 1 from a, jsonb_array_elements(j -> 'setup') s where s ->> 'slug' = 'pa-quiet'),
  'an open shop is not in the setup list');
select ok(exists (select 1 from a, jsonb_array_elements(j -> 'devices') d
                   where d ->> 'branch_id' = 'b0000000-0000-0000-0000-000000000002'
                     and (d ->> 'failed_prints_24h')::int = 1),
  'a branch with a silent bridge and a failed print is listed');
select ok(exists (select 1 from a, jsonb_array_elements(j -> 'quiet') q
                   where q ->> 'slug' = 'pa-quiet' and (q ->> 'prev_7d')::int = 20 and (q ->> 'last_7d')::int = 1),
  'a shop whose orders fell is listed as quiet');
select is((select jsonb_array_length(j -> 'sales_daily') from a), 30, 'sales cover 30 days');
select ok(exists (select 1 from a, jsonb_array_elements(j -> 'top_shops') t
                   where t ->> 'id' = 'a0000000-0000-0000-0000-000000000002' and (t ->> 'sales')::numeric = 480),
  'paid sales count toward the top shops');
select ok(exists (select 1 from a, jsonb_array_elements(j -> 'support') g
                   where g ->> 'tenant_id' = 'a0000000-0000-0000-0000-000000000001' and g ->> 'reason' = 'set up menu'),
  'live setup-team access is listed');
select ok(exists (select 1 from a, jsonb_array_elements(j -> 'partners') p
                   where p ->> 'id' = 'c0000000-0000-0000-0000-000000000001'
                     and (p ->> 'shops')::int = 1 and (p ->> 'sales')::numeric = 480),
  'a partner is credited with the shops it sold and their sales');

select * from finish();
rollback;
