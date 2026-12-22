-- pgTAP: full tax invoices — preconditions, buyer checks, gap-free numbers, reprint.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@t.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@t.test'),
  ('00000000-0000-0000-0000-000000000003', 'cashier@t.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, vat_registered, tax_id, legal_name)
values ('10000000-0000-0000-0000-000000000001', 'T', 'tt-1', 'growth', '00000000-0000-0000-0000-000000000001',
        false, null, 'บริษัท ที จำกัด');
insert into public.branches (id, tenant_id, name, code, settings) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1',
   '{"tax":{"branchCode":"00001","address":"1 Road"}}');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter',  '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'cashier', '20000000-0000-0000-0000-000000000001');
insert into public.bills (id, tenant_id, branch_id, status, subtotal, vat, total) values
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 107, 7, 107),
  ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'paid', 214, 14, 214),
  ('70000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'open', 50, 3.27, 50);

create temp table buyer as select '{"name":"Acme Co.","taxId":"0105555123450","address":"2 Street"}'::jsonb as j;
grant select on buyer to authenticated;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select throws_like($$ select public.issue_tax_invoice('70000000-0000-0000-0000-000000000001', (select j from buyer)) $$,
  '%ข้อมูลภาษี%', 'shop must be VAT registered with a tax id');
reset role;
update public.tenants set vat_registered = true, tax_id = '1101700230708' where id = '10000000-0000-0000-0000-000000000001';

select pg_temp.login('00000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.issue_tax_invoice('70000000-0000-0000-0000-000000000001', (select j from buyer)) $$,
  '42501', null, 'waiters cannot issue tax invoices');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
select throws_like($$ select public.issue_tax_invoice('70000000-0000-0000-0000-000000000001',
  (select jsonb_set(j, '{taxId}', '"0105555123451"') from buyer)) $$, '%ไม่ถูกต้อง%', 'buyer tax id check digit is verified');
select throws_like($$ select public.issue_tax_invoice('70000000-0000-0000-0000-000000000003', (select j from buyer)) $$,
  '%ชำระเงินครบ%', 'only paid bills');
select alike(public.issue_tax_invoice('70000000-0000-0000-0000-000000000001', (select j from buyer)) ->> 'number',
  'TI-B1-____-00001', 'first number of the month');
select alike(public.issue_tax_invoice('70000000-0000-0000-0000-000000000002', (select j from buyer)) ->> 'number',
  'TI-B1-____-00002', 'numbers run on without gaps');
select alike(public.issue_tax_invoice('70000000-0000-0000-0000-000000000001', (select jsonb_set(j, '{name}', '"Other"') from buyer)) ->> 'number',
  'TI-B1-____-00001', 'issuing again returns the same invoice');
select is((select count(*)::int from public.tax_invoices), 2, 'no extra invoice');
select is((select (seller ->> 'name') || '|' || (seller ->> 'branchCode') || '|' || (buyer ->> 'branchCode') from public.tax_invoices
            where bill_id = '70000000-0000-0000-0000-000000000001'), 'บริษัท ที จำกัด|00001|00000', 'seller snapshot, buyer head office default');
select throws_ok($$ insert into public.tax_invoices (tenant_id, branch_id, bill_id, number, seller, buyer, subtotal, discount, service_charge, vat, total, vat_mode)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000003', 'X', '{}', '{}', 0,0,0,0,0,'inclusive') $$,
  '42501', null, 'invoices cannot be written directly');
select throws_ok($$ select * from public.tax_invoice_counters $$, '42501', null, 'counters are private');
reset role;

select * from finish();
rollback;
