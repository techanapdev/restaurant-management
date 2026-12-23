-- pgTAP: landing-page leads. Only the landing API (service_role) adds them, only platform
-- admins read or move them, duplicates within a day fold, and old leads are purged.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

delete from public.sales_leads; -- the seed's examples
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin@lead.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'setup@lead.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'owner@lead.test');
insert into public.platform_staff (user_id, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin'),
  ('00000000-0000-0000-0000-0000000000e2', 'setup');

-- Who may add
select ok(not has_function_privilege('anon', 'public.submit_sales_lead(text, text, text, int, text, text, text, text)', 'execute'),
  'anon cannot call submit_sales_lead directly (only the rate-limited API)');
select ok(not has_function_privilege('authenticated', 'public.submit_sales_lead(text, text, text, int, text, text, text, text)', 'execute'),
  'a signed-in user cannot call submit_sales_lead directly');
select ok(not has_table_privilege('authenticated', 'public.sales_leads', 'insert, update, delete'),
  'nobody writes the table directly');

set local role service_role;
select lives_ok($$ select public.submit_sales_lead(' ร้านทดสอบ ', 'คุณเอ', '081-234-5678', 2, 'lead-1', 'A@Lead.Test', 'growth', 'อยากเห็นเดโม') $$,
  'the landing API (service_role) adds a lead');
select is((select count(*)::int from public.sales_leads), 1, 'one lead stored');
select is((select phone || '|' || email || '|' || shop_name from public.sales_leads), '0812345678|a@lead.test|ร้านทดสอบ',
  'phone digits only, email lower-cased, names trimmed');
select public.submit_sales_lead('ร้านทดสอบ', 'คุณเอ', '0812345678', 2, 'lead-1');
select is((select count(*)::int from public.sales_leads), 1, 'the same phone again within a day does not add a duplicate');
select throws_ok($$ select public.submit_sales_lead('ร้าน', 'คน', '0899999999', 1, 'lead-1', null, 'nope') $$,
  'P0001', 'ไม่พบแพ็กเกจนี้', 'an unknown plan is refused');
select throws_ok($$ select public.submit_sales_lead('ร้าน', 'คน', '0899999999', 1, null) $$,
  'P0001', null, 'no consent version, no lead');
reset role;
select is((select count(*)::int from public.notifications where kind = 'sales_lead' and user_id = '00000000-0000-0000-0000-0000000000e1'), 1,
  'the platform admin is notified once');

-- Who may read and move
select pg_temp.login('00000000-0000-0000-0000-0000000000e2');
select is((select count(*)::int from public.sales_leads), 0, 'the setup team does not see leads');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000e1');
select is((select count(*)::int from public.sales_leads), 1, 'a platform admin sees leads');
select lives_ok($$ select public.set_sales_lead_status((select id from public.sales_leads), 'contacted') $$,
  'a platform admin moves a lead to contacted');
reset role;

-- Retention
update public.sales_leads set updated_at = now() - interval '13 months';
set local role service_role;
select is(public.purge_sales_leads(), 1, 'leads untouched for a year are purged');
reset role;

select * from finish();
rollback;
