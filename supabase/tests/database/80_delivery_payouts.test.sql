-- pgTAP: report files from delivery apps: who may add them, one file once, overlapping files, and what is compared.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '80000000-0000-0000-0000-00000000000' || p, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
insert into auth.users (id, email) select ('80000000-0000-0000-0000-00000000000' || n)::uuid, 'u' || n || '@a80.test' from generate_series(1, 5) n;
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status) values
  ('80000000-0000-0000-0000-0000000000a1', 'ร้านเดลิเวอรี', 'a80', 'growth', '80000000-0000-0000-0000-000000000001', 'active'),
  ('80000000-0000-0000-0000-0000000000a2', 'ร้านอื่น', 'a80-2', 'growth', '80000000-0000-0000-0000-000000000005', 'active');
insert into public.branches (id, tenant_id, name, code) values
  ('80000000-0000-0000-0000-0000000000b1', '80000000-0000-0000-0000-0000000000a1', 'B1', 'B1'),
  ('80000000-0000-0000-0000-0000000000b2', '80000000-0000-0000-0000-0000000000a1', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-000000000002', 'cashier', '80000000-0000-0000-0000-0000000000b1'),
  ('80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-000000000003', 'branch_manager', '80000000-0000-0000-0000-0000000000b1'),
  ('80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-000000000004', 'branch_manager', '80000000-0000-0000-0000-0000000000b2');
update public.tenant_terms set deal_features = '{"delivery_apps": true}' where tenant_id = '80000000-0000-0000-0000-0000000000a1';
\set b1 '''80000000-0000-0000-0000-0000000000b1'''

-- An order keyed in at the branch, paid or not.
create function pg_temp.keyed(p_n int, p_ref text, p_total numeric, p_status text, p_at timestamptz) returns void language plpgsql as $$
declare
  s uuid := ('80000000-0000-0000-0001-' || lpad(p_n::text, 12, '0'))::uuid;
begin
  insert into public.table_sessions (id, tenant_id, branch_id, label) values (s, '80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-0000000000b1', 'x');
  insert into public.orders (id, tenant_id, branch_id, session_id, channel, delivery_app, delivery_ref, created_at, client_created_at)
  values (gen_random_uuid(), '80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-0000000000b1', s, 'delivery', 'grab', p_ref, p_at, p_at);
  insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, total, closed_at)
  values (gen_random_uuid(), '80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-0000000000b1', s, p_status::public.bill_status, p_total, p_total, case when p_status = 'paid' then p_at + interval '3 hours' end);
end $$;
create function pg_temp.line(p_ref text, p_day text, p_gross numeric, p_kind text default 'order', p_label text default null) returns jsonb language sql as $$
  select jsonb_build_object('kind', p_kind, 'ref', p_ref, 'date', p_day, 'gross', p_gross, 'fee', case when p_kind = 'order' then p_gross * 0.3 else 0 end,
                            'net', case when p_kind = 'order' then p_gross * 0.7 else -20 end, 'label', p_label) $$;
create function pg_temp.import(p_n int, p_lines jsonb, p_hash text default null, p_app text default 'grab') returns uuid language sql as $$
  select public.import_delivery_statement(('80000000-0000-0000-0002-' || lpad(p_n::text, 12, '0'))::uuid, '80000000-0000-0000-0000-0000000000b1', p_app, 'report.csv',
    coalesce(p_hash, lpad(p_n::text, 64, '0')), '{"ref": "Order ID"}', p_lines) $$;

-- Who
select pg_temp.login('2');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)))$$, 'PT404', null, 'not a cashier');
select pg_temp.login('4');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)))$$, 'PT404', null, 'nor another branch''s manager');
select throws_ok($$insert into public.delivery_statements (id) values (gen_random_uuid())$$, '42501', null, 'nobody writes directly');
select pg_temp.login('3');

-- One file once
select throws_ok($$select pg_temp.import(1, '[]')$$, 'P0001', null, 'an empty file');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2036-12-10', 100)))$$, 'P0001', null, 'a day to come');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 1000001)))$$, 'P0001', null, 'an amount too large');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line(null, '2026-12-10', 100)))$$, '23514', null, 'an order without a number');
select throws_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)), null, 'ubereats')$$, '23514', null, 'an app we do not know');
select lives_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100), pg_temp.line('A2', '2026-12-11', 50),
  pg_temp.line(null, '2026-12-11', 0, 'other', 'Ads'), pg_temp.line(null, '2026-12-11', 0, 'other', 'Ads')))$$, 'a report');
select is((select row(from_day, to_day, orders, net)::text from public.delivery_statements), '(2026-12-10,2026-12-11,2,65.00)', 'its days, orders and payout are worked out here');
select lives_ok($$select pg_temp.import(1, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)))$$, 'sent again after a lost answer');
select is((select count(*) from public.delivery_statement_lines), 4::bigint, 'and kept once');
select throws_ok($$select pg_temp.import(2, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)), lpad('1', 64, '0'))$$, 'PT409', null, 'the same file chosen again');

-- Overlapping files
reset role;
update public.delivery_statements set created_at = now() - interval '1 hour';
select pg_temp.login('3');
select pg_temp.import(3, jsonb_build_array(pg_temp.line('A2', '2026-12-11', 55), pg_temp.line(null, '2026-12-11', 0, 'other', 'Ads'), pg_temp.line('A3', '2026-12-12', 70)));
create temp view lines as select l ->> 'ref' as ref, l ->> 'kind' as kind, (l ->> 'gross')::numeric as gross
  from jsonb_array_elements(public.delivery_check('80000000-0000-0000-0000-0000000000b1', '2026-12-10', '2026-12-12') -> 'lines') l;
select is((select array_agg(ref || ' ' || gross order by ref) from lines where kind = 'order'), '{A1 100.00,A2 55.00,A3 70.00}', 'an order counts once, as the newest file has it');
select is((select count(*) from lines where kind = 'other'), 2::bigint, 'two equal ads in one file stay two');

-- What is compared
reset role;
select pg_temp.keyed(1, 'A1', 100, 'paid', '2026-12-10 12:00+07');
select pg_temp.keyed(2, 'A2', 55, 'open', '2026-12-11 12:00+07');
select pg_temp.keyed(3, 'A3', 70, 'paid', '2026-12-12 23:30+07');
select pg_temp.keyed(4, 'A9', 70, 'paid', '2026-12-20 12:00+07');
select pg_temp.login('3');
select is((select jsonb_agg(x - 'id') from jsonb_array_elements(public.delivery_check(:b1, '2026-12-10', '2026-12-12') -> 'bills') x),
  '[{"app": "grab", "ref": "A1", "date": "2026-12-10", "total": 100.00}, {"app": "grab", "ref": "A3", "date": "2026-12-12", "total": 70.00}]'::jsonb,
  'paid orders on the day they were placed');
select is(jsonb_array_length(public.delivery_check(:b1, '2026-12-11', '2026-12-11') -> 'bills'), 2, 'with a day either side');
select throws_ok(format('select public.delivery_check(%L, %L, %L)', :b1, '2026-01-01', '2026-12-01'), 'P0001', null, 'three months at most');

-- Money received, and removal
select lives_ok($$select public.set_statement_received('80000000-0000-0000-0002-000000000001', 60)$$, 'what reached the bank');
select is((select received from public.delivery_statements where file_hash = lpad('1', 64, '0')), 60.00, 'is kept');
select throws_ok($$select public.set_statement_received('80000000-0000-0000-0002-000000000001', -1)$$, 'P0001', null, 'not below zero');
select pg_temp.login('4');
select is((select count(*) from public.delivery_statements), 0::bigint, 'another branch sees nothing');
select throws_ok($$select public.delete_delivery_statement('80000000-0000-0000-0002-000000000001')$$, 'PT404', null, 'and removes nothing');
select throws_ok(format('select public.delivery_check(%L, %L, %L)', :b1, '2026-12-10', '2026-12-12'), 'PT404', null, 'or compares');
select pg_temp.login('3');
select lives_ok($$select public.delete_delivery_statement('80000000-0000-0000-0002-000000000001')$$, 'removed');
select is((select count(*) from public.delivery_statement_lines), 3::bigint, 'with its lines');
select lives_ok($$select pg_temp.import(4, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)), lpad('1', 64, '0'))$$, 'and can be added again');

-- Only with the add-on
reset role;
update public.tenant_terms set deal_features = '{}' where tenant_id = '80000000-0000-0000-0000-0000000000a1';
select pg_temp.login('3');
select throws_ok($$select pg_temp.import(5, jsonb_build_array(pg_temp.line('A1', '2026-12-10', 100)))$$, 'PT403', null, 'not without the add-on');
reset role;
select * from finish();
rollback;
