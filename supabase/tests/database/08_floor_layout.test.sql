-- pgTAP: floor plan editing — permissions, versions, table placement, zones.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@f.test'),
  ('00000000-0000-0000-0000-000000000002', 'waiter@f.test'),
  ('00000000-0000-0000-0000-000000000003', 'manager@f.test');
insert into public.tenants (id, name, slug, plan_key, owner_user_id)
values ('10000000-0000-0000-0000-000000000001', 'F', 'ff-1', 'growth', '00000000-0000-0000-0000-000000000001');
insert into public.branches (id, tenant_id, name, code) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'B1', 'B1'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'B2', 'B2');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'waiter',         '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'branch_manager', '20000000-0000-0000-0000-000000000001');
insert into public.dining_tables (id, tenant_id, branch_id, label) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T1'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'T2'),
  ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'X1');

create temp table v (area uuid);
grant all on v to authenticated;

select pg_temp.login('00000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.create_floor_area('20000000-0000-0000-0000-000000000001', 'ชั้น 1', 1000, 800) $$,
  '42501', null, 'waiters cannot draw the floor plan');
reset role;

select pg_temp.login('00000000-0000-0000-0000-000000000003');
insert into v select (public.create_floor_area('20000000-0000-0000-0000-000000000001', 'ชั้น 1', 1000, 800) ->> 'id')::uuid;
select throws_like($$ select public.create_floor_area('20000000-0000-0000-0000-000000000001', 'ชั้น 1', 1000, 800) $$,
  '%ชื่อนี้%', 'area names are unique per branch');

-- T1 in the "แอร์" zone, T2 outside any zone, a new table T3, labels of T1/T2 swapped.
select is(public.save_floor_area((select area from v), 1, '{"name":"ชั้น 1","width":1000,"height":800}',
  '[{"kind":"zone","label":"แอร์","color":"#fef3c7","x":250,"y":400,"w":500,"h":800,"rotation":0},
    {"kind":"kitchen","label":"ครัว","x":900,"y":100,"w":200,"h":200,"rotation":0}]',
  '[{"id":"30000000-0000-0000-0000-000000000001","label":"T2","seats":4,"shape":"rect","x":200,"y":300,"w":120,"h":80,"rotation":90},
    {"id":"30000000-0000-0000-0000-000000000002","label":"T1","seats":2,"shape":"round","x":700,"y":500,"w":80,"h":80,"rotation":0},
    {"id":"30000000-0000-0000-0000-000000000003","label":"T3","seats":6,"shape":"booth","x":300,"y":600,"w":180,"h":90,"rotation":0}]'
  ) ->> 'version', '2', 'save bumps the version');
select is((select string_agg(label || ':' || zone || ':' || (layout ->> 'shape'), ',' order by id) from public.dining_tables
            where branch_id = '20000000-0000-0000-0000-000000000001'),
  'T2:แอร์:rect,T1:ชั้น 1:round,T3:แอร์:booth', 'labels swap, zones derive, new tables are created');
select is((select count(*)::int from public.floor_elements where area_id = (select area from v)), 2, 'elements stored');
select throws_ok($$ select public.save_floor_area((select area from v), 1, '{"name":"ชั้น 1","width":1000,"height":800}', '[]', '[]') $$,
  'PT409', null, 'a stale version is refused');
select throws_like($$ select public.save_floor_area((select area from v), 2, '{"name":"ชั้น 1","width":1000,"height":800}',
  '[{"kind":"plant","x":1200,"y":10,"w":50,"h":50,"rotation":0}]', '[]') $$, '%นอกขอบ%', 'elements must be inside the area');
select throws_like($$ select public.save_floor_area((select area from v), 2, '{"name":"ชั้น 1","width":1000,"height":800}', '[]',
  '[{"id":"30000000-0000-0000-0000-000000000009","label":"X1","seats":4,"shape":"rect","x":100,"y":100,"w":100,"h":100,"rotation":0}]') $$,
  '%สาขาอื่น%', 'tables of another branch cannot be placed');
select throws_like($$ select public.save_floor_area((select area from v), 2, '{"name":"ชั้น 1","width":1000,"height":800}', '[]',
  '[{"id":"30000000-0000-0000-0000-000000000001","label":"T1","seats":4,"shape":"rect","x":100,"y":100,"w":100,"h":100,"rotation":0},
    {"id":"30000000-0000-0000-0000-000000000002","label":"T1","seats":4,"shape":"rect","x":300,"y":100,"w":100,"h":100,"rotation":0}]') $$,
  '%ซ้ำ%', 'duplicate labels are refused');
-- Leaving T3 out unplaces it.
select is(public.save_floor_area((select area from v), 2, '{"name":"ชั้นล่าง","width":1000,"height":800}', '[]',
  '[{"id":"30000000-0000-0000-0000-000000000001","label":"T2","seats":4,"shape":"rect","x":200,"y":300,"w":120,"h":80,"rotation":-90}]'
  ) ->> 'version', '3', 'second save');
select is((select coalesce(area_id::text, 'none') || ':' || layout::text from public.dining_tables where label = 'T3'), 'none:{}', 'unlisted tables are unplaced');
select is((select (layout ->> 'rotation') || ':' || zone from public.dining_tables where id = '30000000-0000-0000-0000-000000000001'),
  '270:ชั้นล่าง', 'rotation normalised; no zone → area name');
select throws_ok($$ insert into public.floor_elements (tenant_id, branch_id, area_id, kind, x, y, w, h)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', (select area from v), 'plant', 1, 1, 10, 10) $$,
  '42501', null, 'no direct writes');
select public.delete_floor_area((select area from v));
select is((select count(*)::int from public.dining_tables where area_id is not null), 0, 'deleting an area unplaces its tables');
reset role;

select * from finish();
rollback;
