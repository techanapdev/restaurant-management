-- pgTAP: undoing "add table" and "merge" (move, remove, split, delete a table), a shop's own
-- floor assets, shops billed by a partner, and the read-only customer view.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.tables_of(p uuid) returns text language sql security definer as $$
  select string_agg(d.label, '+' order by d.label) from public.table_session_tables x join public.dining_tables d on d.id = x.table_id where x.session_id = p $$;
grant execute on all functions in schema pg_temp to authenticated;

-- a0 owner, a1 cashier, a2 manager of shop f0 (pays us); a3 owner of f1 (partner bills it)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000420a0', 'owner42@shop.test'), ('00000000-0000-0000-0000-0000000420a1', 'cashier42@shop.test'), ('00000000-0000-0000-0000-0000000420a2', 'manager42@shop.test'), ('00000000-0000-0000-0000-0000000420a3', 'other42@shop.test');
insert into public.partners (id, name) values ('00000000-0000-0000-0000-0000000420e0', 'พาร์ตเนอร์ 42');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by, status, trial_ends_at) values
  ('00000000-0000-0000-0000-0000000420f0', 'ร้าน 42', 'shop-42', 'growth', '00000000-0000-0000-0000-0000000420a0', null, 'platform', 'trial', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000420f1', 'ร้านพาร์ตเนอร์ 42', 'partner-42', 'growth', '00000000-0000-0000-0000-0000000420a3', '00000000-0000-0000-0000-0000000420e0', 'partner', 'trial', now() - interval '1 day');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420f0', 'หนึ่ง', 'ONE'), ('00000000-0000-0000-0000-0000000420b1', '00000000-0000-0000-0000-0000000420f1', 'อื่น', 'OTH');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420a1', 'cashier', '00000000-0000-0000-0000-0000000420b0'), ('00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420a2', 'branch_manager', '00000000-0000-0000-0000-0000000420b0');
insert into public.dining_tables (id, tenant_id, branch_id, label, seats) values
  ('00000000-0000-0000-0000-0000000420d1', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A1', 4), ('00000000-0000-0000-0000-0000000420d2', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A2', 4), ('00000000-0000-0000-0000-0000000420d3', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A3', 4), ('00000000-0000-0000-0000-0000000420d4', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A4', 4), ('00000000-0000-0000-0000-0000000420d9', '00000000-0000-0000-0000-0000000420f1', '00000000-0000-0000-0000-0000000420b1', 'Z9', 4);
update public.tenants set trial_ends_at = now() + interval '9 days' where id = '00000000-0000-0000-0000-0000000420f0';

insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, guests_child) values ('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A1+A2', 4, 1);
insert into public.table_session_tables (tenant_id, session_id, table_id) values ('00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d1'), ('00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d2');
insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at) values
  ('00000000-0000-0000-0000-000000042051', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420c1', 'dine_in', now()), ('00000000-0000-0000-0000-000000042052', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420c1', 'dine_in', now());
insert into public.order_items (id, tenant_id, branch_id, order_id, name, qty, unit_price) values (gen_random_uuid(), '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-000000042051', 'ก', 1, 100), (gen_random_uuid(), '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-000000042052', 'ข', 1, 50);

-- Move and remove ---------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000420a1');
select lives_ok($$ select public.move_session_table('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d2', '00000000-0000-0000-0000-0000000420d3') $$, 'a cashier moves one table of a party');
select is(pg_temp.tables_of('00000000-0000-0000-0000-0000000420c1'), 'A1+A3', 'the old table is free, the new one is used');
select throws_ok($$ select public.move_session_table('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d2', '00000000-0000-0000-0000-0000000420d4') $$, 'P0001', null, 'a table the party does not use cannot be moved');
select throws_ok($$ select public.move_session_table('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d1', '00000000-0000-0000-0000-0000000420d9') $$, null, null, 'not to another shop''s table');
select lives_ok($$ select public.remove_table_from_session('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d3') $$, 'an added table can be taken away');
select throws_ok($$ select public.remove_table_from_session('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d1') $$, 'P0001', null, 'the last table stays');
select lives_ok($$ select public.add_table_to_session('00000000-0000-0000-0000-0000000420c1', '00000000-0000-0000-0000-0000000420d2') $$, 'and added back');

-- Split ---------------------------------------------------------------------------
select throws_ok($$ select public.split_table_session('00000000-0000-0000-0000-0000000420c1', array['00000000-0000-0000-0000-0000000420d1','00000000-0000-0000-0000-0000000420d2']::uuid[], 2, 0) $$, 'P0001', null, 'the first party keeps a table');
select throws_ok($$ select public.split_table_session('00000000-0000-0000-0000-0000000420c1', array['00000000-0000-0000-0000-0000000420d2']::uuid[], 4, 1) $$, 'P0001', null, 'and a guest');
select throws_ok($$ select public.split_table_session('00000000-0000-0000-0000-0000000420c1', array['00000000-0000-0000-0000-0000000420d2']::uuid[], 2, 0, array['00000000-0000-0000-0000-000000042059']::uuid[]) $$, 'P0001', null, 'only the party''s own orders move');
create temp table split as select public.split_table_session('00000000-0000-0000-0000-0000000420c1', array['00000000-0000-0000-0000-0000000420d2']::uuid[], 1, 1, array['00000000-0000-0000-0000-000000042052']::uuid[]) as id;
select is((select pg_temp.tables_of(id) from split), 'A2', 'the new party has the chosen table');
select pg_temp.logout();
select results_eq($$ select guests_adult, guests_child, label from public.table_sessions where id = '00000000-0000-0000-0000-0000000420c1' $$, $$ values (3, 0, 'A1') $$, 'guests and label of the first party');
select is((select session_id from public.orders where id = '00000000-0000-0000-0000-000000042052'), (select id from split), 'the chosen order moved');
select is((select session_id from public.orders where id = '00000000-0000-0000-0000-000000042051'), '00000000-0000-0000-0000-0000000420c1'::uuid, 'the other order stayed');

select pg_temp.login('00000000-0000-0000-0000-0000000420a1');
select lives_ok($$ select public.merge_table_sessions('00000000-0000-0000-0000-0000000420c1', (select id from split)) $$, 'merging undoes the split');
select pg_temp.logout();
insert into public.bills (id, tenant_id, branch_id, session_id, status) values ('00000000-0000-0000-0000-000000042061', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420c1', 'open');
select pg_temp.login('00000000-0000-0000-0000-0000000420a1');
select throws_ok($$ select public.split_table_session('00000000-0000-0000-0000-0000000420c1', array['00000000-0000-0000-0000-0000000420d2']::uuid[], 1, 0) $$, 'P0001', null, 'no split once a bill exists');

-- Delete a table ----------------------------------------------------------------
select throws_ok($$ select public.retire_dining_table('00000000-0000-0000-0000-0000000420d4') $$, '42501', null, 'a cashier cannot delete tables');
select pg_temp.login('00000000-0000-0000-0000-0000000420a2');
select throws_ok($$ select public.retire_dining_table('00000000-0000-0000-0000-0000000420d1') $$, 'P0001', null, 'nor anyone a table in use');
select throws_ok($$ select public.retire_dining_table('00000000-0000-0000-0000-0000000420d9') $$, 'PT404', null, 'nor another shop''s');
select lives_ok($$ select public.retire_dining_table('00000000-0000-0000-0000-0000000420d4') $$, 'a manager deletes a free table');
select pg_temp.logout();
select is((select active from public.dining_tables where id = '00000000-0000-0000-0000-0000000420d4'), false, 'it is gone from the branch');
select lives_ok($$ insert into public.dining_tables (tenant_id, branch_id, label, seats) values ('00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'A4', 2) $$, 'its name can be used again');

-- Own assets ----------------------------------------------------------------------
insert into public.floor_areas (id, tenant_id, branch_id, name, width_cm, height_cm) values ('00000000-0000-0000-0000-000000042080', '00000000-0000-0000-0000-0000000420f0', '00000000-0000-0000-0000-0000000420b0', 'ชั้น', 800, 600);
insert into public.floor_assets (id, tenant_id, name, width_cm, height_cm) values ('00000000-0000-0000-0000-000000042071', '00000000-0000-0000-0000-0000000420f1', 'ของร้านอื่น', 50, 50);
select pg_temp.login('00000000-0000-0000-0000-0000000420a1');
select throws_ok($$ insert into public.floor_assets (tenant_id, name, width_cm, height_cm) values ('00000000-0000-0000-0000-0000000420f0', 'x', 50, 50) $$, '42501', null, 'a cashier cannot add assets');
select pg_temp.login('00000000-0000-0000-0000-0000000420a2');
select lives_ok($$ insert into public.floor_assets (tenant_id, name, width_cm, height_cm) values ('00000000-0000-0000-0000-0000000420f0', 'ตู้เค้ก', 120, 60) $$, 'a manager can');
select throws_ok($$ insert into public.floor_assets (tenant_id, name, width_cm, height_cm) values ('00000000-0000-0000-0000-0000000420f1', 'x', 50, 50) $$, '42501', null, 'not in another shop');
select throws_ok($$ insert into public.floor_assets (tenant_id, name, width_cm, height_cm, image_path) values ('00000000-0000-0000-0000-0000000420f0', 'x', 50, 50, '00000000-0000-0000-0000-0000000420f1/floor-assets/a.webp') $$, '23514', null, 'nor with another shop''s picture');
select is((select string_agg(name, ',') from public.floor_assets), 'ตู้เค้ก', 'only the shop''s own are seen');
select lives_ok(format($$ select public.save_floor_area('00000000-0000-0000-0000-000000042080', 1, '{"name":"ชั้น","width":800,"height":600}', '[{"kind":"custom","assetId":"%s","x":100,"y":100,"w":120,"h":60,"rotation":0}]', '[]') $$, (select id from public.floor_assets)), 'it goes on the plan');
select throws_ok($$ select public.save_floor_area('00000000-0000-0000-0000-000000042080', 2, '{"name":"ชั้น","width":800,"height":600}', '[{"kind":"custom","assetId":"00000000-0000-0000-0000-000000042071","x":100,"y":100,"w":50,"h":50,"rotation":0}]', '[]') $$, 'P0001', null, 'another shop''s asset does not');
select throws_ok($$ select public.save_floor_area('00000000-0000-0000-0000-000000042080', 2, '{"name":"ชั้น","width":800,"height":600}', '[]', '[{"id":"00000000-0000-0000-0000-0000000420d4","label":"B1","shape":"rect","seats":2,"x":100,"y":100,"w":80,"h":80}]') $$, 'P0001', null, 'a deleted table does not come back through an old editor');

-- Customer view ---------------------------------------------------------------------
select is(public.customer_view_table('00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420d1', 'menu') ->> 'table', 'A1', 'a manager sees a table''s ordering page');
select ok(position((select qr_token::text from public.dining_tables where id = '00000000-0000-0000-0000-0000000420d1') in public.customer_view_table('00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420d1', 'menu')::text) = 0, 'without its secret token');
select throws_ok($$ select public.customer_view_table('00000000-0000-0000-0000-0000000420b1', '00000000-0000-0000-0000-0000000420d9', 'menu') $$, 'PT404', null, 'not another shop''s');
select is(public.customer_view_member('00000000-0000-0000-0000-0000000420b0') #>> '{area,bookings}', '[]', 'the member page shows nobody''s bookings');
select pg_temp.login('00000000-0000-0000-0000-0000000420a1');
select throws_ok($$ select public.customer_view_table('00000000-0000-0000-0000-0000000420b0', '00000000-0000-0000-0000-0000000420d1', 'menu') $$, 'PT404', null, 'a cashier has no customer view');
select throws_ok($$ select public.customer_view_member('00000000-0000-0000-0000-0000000420b0') $$, 'PT404', null, 'of either page');
select pg_temp.logout();
select is((select string_agg(provolatile::text, '') from pg_proc where proname in ('customer_view_table', 'customer_view_member', 'member_area')), 'sss', 'they are STABLE, so they cannot write');

-- Partner billing -----------------------------------------------------------------
select throws_ok($$ insert into public.subscription_payments (tenant_id, plan_key, amount, method) values ('00000000-0000-0000-0000-0000000420f1', 'growth', 100, 'card') $$, 'P0001', null, 'a shop its partner bills never pays us');
select lives_ok($$ insert into public.subscription_payments (tenant_id, plan_key, amount, method) values ('00000000-0000-0000-0000-0000000420f0', 'growth', 100, 'card') $$, 'other shops do');
select is(app.payment_overdue('00000000-0000-0000-0000-0000000420f1'), false, 'nor is it locked when the trial ends');
update public.tenants set trial_ends_at = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000420f0';
select is(app.payment_overdue('00000000-0000-0000-0000-0000000420f0'), true, 'other shops are');
select pg_temp.login('00000000-0000-0000-0000-0000000420a3');
select is(public.shop_contact('00000000-0000-0000-0000-0000000420f1') ->> 'partnerName', 'พาร์ตเนอร์ 42', 'the owner sees who bills them');
select pg_temp.login('00000000-0000-0000-0000-0000000420a0');
select throws_ok($$select public.shop_contact('00000000-0000-0000-0000-0000000420f1')$$, '42501', null, 'others do not');
select pg_temp.logout();

select * from finish();
rollback;
