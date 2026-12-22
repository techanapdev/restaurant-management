-- Local simulation only: two fictional shops for the migrator to import into.
-- Owned by the demo owner, with a 30-day setup grant for the demo setup user
-- (as if the owner had ticked "let the setup team set up my shop").
-- Safe to run again: it resets both shops.
\set ON_ERROR_STOP on
begin;
delete from public.audit_log where tenant_id in ('5e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000002');
delete from public.tenants where slug in ('sim-template', 'sim-loyverse');
delete from migration.runs where tenant_id in ('5e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000002');

insert into public.tenants (id, name, slug, plan_key, owner_user_id, status)
select '5e000000-0000-0000-0000-000000000001', 'ร้านจำลอง (ย้ายจากเทมเพลต)', 'sim-template', 'growth', u.id, 'trial'
  from auth.users u where u.email = 'owner@demo.local';
insert into public.tenants (id, name, slug, plan_key, owner_user_id, status)
select '5e000000-0000-0000-0000-000000000002', 'ร้านจำลอง (ย้ายจาก Loyverse)', 'sim-loyverse', 'growth', u.id, 'trial'
  from auth.users u where u.email = 'owner@demo.local';

insert into public.branches (id, tenant_id, name, code) values
  ('5e000000-0000-0000-0001-000000000001', '5e000000-0000-0000-0000-000000000001', 'สาขาหลัก', 'SIM-T1'),
  ('5e000000-0000-0000-0001-000000000002', '5e000000-0000-0000-0000-000000000001', 'สาขาสอง', 'SIM-T2'),
  ('5e000000-0000-0000-0001-000000000003', '5e000000-0000-0000-0000-000000000002', 'สาขาอารีย์', 'SIM-L1'),
  ('5e000000-0000-0000-0001-000000000004', '5e000000-0000-0000-0000-000000000002', 'สาขาสยาม', 'SIM-L2');

insert into public.role_assignments (tenant_id, user_id, role_key)
select t.id, t.owner_user_id, 'owner' from public.tenants t where t.slug in ('sim-template', 'sim-loyverse');

insert into public.support_grants (tenant_id, user_id, role_key, reason, granted_by, starts_at, expires_at)
select t.id, s.id, 'brand_manager', 'ตั้งค่าร้านและย้ายข้อมูล (จำลอง)', t.owner_user_id, now(), now() + interval '30 days'
  from public.tenants t, auth.users s
 where t.slug in ('sim-template', 'sim-loyverse') and s.email = 'setup@demo.local';
commit;
