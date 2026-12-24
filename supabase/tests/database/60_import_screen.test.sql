-- pgTAP: the setup team's import screen. Who may do each step, tickets, approval, clean-up.
begin;
create extension if not exists pgtap with schema extensions;
select plan(63);
create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000600' || p)::uuid $$;
create function pg_temp.login(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.as_worker(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  set local role migrator;
  execute p_sql into v;
  reset role;
  return v;
end $$;
create temp table mem (k text primary key, v text);
grant all on mem to authenticated, migrator;
create function pg_temp.g(p text) returns text language sql stable as $$ select v from mem where k = p $$;
create function pg_temp.put(p text, q text) returns void language sql as $$
  insert into mem values (p, q) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.import() returns jsonb language sql stable as $$
  select j from jsonb_array_elements(public.setup_imports(pg_temp.u('f0')) -> 'imports') j where j ->> 'id' = pg_temp.g('i') $$;
grant execute on all functions in schema pg_temp to authenticated, anon, migrator;

-- a0 our setup staff with a grant; a1 our staff without one; b0 partner of e0 with a grant; c0 stranger with
-- a grant but on no team; d0 the owner; f0 the shop (looked after by the partner), f1 another shop.
insert into auth.users (id, email) select pg_temp.u(x), x || '-60@shop.test' from unnest(array['a0','a1','b0','c0','d0','d1']) x;
insert into public.platform_staff (user_id, role) values (pg_temp.u('a0'), 'setup'), (pg_temp.u('a1'), 'admin');
insert into public.partners (id, name, commission_rate) values (pg_temp.u('e0'), 'พาร์ตเนอร์ 60', 0);
insert into public.partner_members (partner_id, user_id) values (pg_temp.u('e0'), pg_temp.u('b0'));
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by) values
  (pg_temp.u('f0'), 'ร้านนำเข้า 60', 'import-60', 'growth', pg_temp.u('d0'), pg_temp.u('e0'), 'partner'),
  (pg_temp.u('f1'), 'ร้านอื่น 60', 'other-60', 'growth', pg_temp.u('d1'), null, 'platform');
insert into public.branches (id, tenant_id, name, code) values (pg_temp.u('70'), pg_temp.u('f0'), 'หลัก', 'MAIN');
insert into public.support_grants (id, tenant_id, user_id, role_key, reason, granted_by, starts_at, expires_at)
select pg_temp.u(g), pg_temp.u('f0'), pg_temp.u(x), 'brand_manager', 'ย้ายข้อมูล', pg_temp.u('d0'), now() - interval '1 day', now() + interval '20 days'
  from (values ('10','a0'), ('11','b0'), ('12','c0')) v(g, x);

-- Nobody reaches the tables or the worker's functions directly.
select ok(not has_table_privilege('authenticated', 'migration.imports', 'select'), 'people cannot read imports directly');
select ok(not has_table_privilege('migrator', 'migration.imports', 'select'), 'nor can the worker');
select ok(not has_schema_privilege('authenticated', 'migration', 'usage'), 'people cannot call the worker''s functions');
select ok(has_function_privilege('migrator', 'migration.claim_step(text)', 'execute'), 'the worker redeems tickets');
select ok(not has_function_privilege('migrator', 'migration.by_ticket(text)', 'execute'), 'but has nothing more than it needs');
select ok(not has_function_privilege('migrator', 'migration.end_import(migration.imports)', 'execute'), 'and cannot end imports');
select ok(not has_function_privilege('authenticated', 'public.expire_imports()', 'execute'), 'clean-up is for the daily job');
select ok(not has_function_privilege('anon', 'public.setup_imports(uuid)', 'execute'), 'nothing for signed-out visitors');

-- Who may start.
select pg_temp.login('a1');
select throws_ok($$ select public.open_import(pg_temp.u('f0'), 'loyverse') $$, 'PT403', null, 'an admin the owner has not let in cannot start');
select throws_ok($$ select public.setup_imports(pg_temp.u('f0')) $$, 'PT403', null, 'or look');
select pg_temp.logout();
select pg_temp.login('c0');
select throws_ok($$ select public.open_import(pg_temp.u('f0'), 'loyverse') $$, 'PT404', null, 'a grant alone is not enough: not on the setup team');
select pg_temp.logout();
select pg_temp.login('d0');
select throws_ok($$ select public.open_import(pg_temp.u('f0'), 'loyverse') $$, 'PT404', null, 'the owner approves, the team imports');
select pg_temp.logout();
select pg_temp.login('b0');
select throws_ok($$ select public.open_import(pg_temp.u('f1'), 'loyverse') $$, 'PT404', null, 'a partner cannot import into a shop it does not look after');
select lives_ok($$ select pg_temp.put('partner', public.open_import(pg_temp.u('f0'), 'loyverse')::text) $$, 'the shop''s partner can');
select pg_temp.logout();

select pg_temp.login('a0');
select throws_ok($$ select public.open_import(pg_temp.u('f0'), 'template-v1') $$, 'PT409', null, 'one open import per shop');
select throws_ok($$ select public.set_import_mapping(pg_temp.g('partner')::uuid, '{}') $$, 'PT404', null, 'another person''s import cannot be changed');
select is(public.close_import(pg_temp.g('partner')::uuid) ->> 'status', 'cancelled', 'but one left behind can be closed');
select throws_ok($$ select public.open_import(pg_temp.u('f0'), 'csv') $$, '23514', null, 'known sources only');
select pg_temp.put('i', public.open_import(pg_temp.u('f0'), 'mapped-v1')::text);
select pg_temp.put('dir', pg_temp.u('f0') || '/' || pg_temp.g('i') || '/');
select pg_temp.put('f', pg_temp.g('dir') || '11111111-1111-1111-1111-111111111111.csv');
select pg_temp.put('f2', pg_temp.g('dir') || '22222222-2222-2222-2222-222222222222.csv');

-- Files.
select lives_ok($$ insert into storage.objects (bucket_id, name, owner) values ('shop-imports', pg_temp.g('f'), pg_temp.u('a0')), ('shop-imports', pg_temp.g('f2'), pg_temp.u('a0')) $$, 'uploads into its own folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('shop-imports', pg_temp.g('dir') || 'evil.html') $$, '42501', null, 'only csv and xlsx with our own names');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('shop-imports', pg_temp.u('f1') || '/' || pg_temp.g('i') || '/11111111-1111-1111-1111-111111111111.csv') $$, '42501', null, 'not under another shop');
select throws_ok($$ select public.begin_import_step(pg_temp.g('i')::uuid, 'check') $$, 'P0001', null, 'no check without files');
select throws_ok($$ select public.set_import_files(pg_temp.g('i')::uuid, jsonb_build_array(jsonb_build_object('path', pg_temp.g('dir') || '33333333-3333-3333-3333-333333333333.csv', 'name', '1.csv', 'label', 'x'))) $$, 'P0001', null, 'a file must have been uploaded');
select throws_ok($$ select public.set_import_files(pg_temp.g('i')::uuid, jsonb_build_array(jsonb_build_object('path', pg_temp.g('f'), 'name', '../1.csv', 'label', 'x'))) $$, 'P0001', null, 'the worker''s file name is plain');
select results_eq($$ select public.set_import_files(pg_temp.g('i')::uuid, jsonb_build_array(jsonb_build_object('path', pg_temp.g('f'), 'name', '1.csv', 'label', 'เมนู.csv'))) $$,
  $$ select pg_temp.g('f2') $$, 'files kept, and the unused one named for removal');
select ok(not (pg_temp.import() #> '{files,0}') ? 'path', 'the page is not told storage paths');
select pg_temp.logout();
select pg_temp.login('b0');
select is((select count(*)::int from storage.objects where bucket_id = 'shop-imports'), 0, 'another setup person cannot read the files');
select pg_temp.logout();
select pg_temp.login('d1');
select is((select count(*)::int from storage.objects where bucket_id = 'shop-imports'), 0, 'nor can anyone else');
select pg_temp.logout();

-- A check: one ticket, used once.
select pg_temp.login('a0');
select pg_temp.put('t', public.begin_import_step(pg_temp.g('i')::uuid, 'check') ->> 'ticket');
select throws_ok($$ select public.begin_import_step(pg_temp.g('i')::uuid, 'check') $$, 'PT409', null, 'one step at a time');
select throws_ok($$ select public.close_import(pg_temp.g('i')::uuid) $$, 'PT409', null, 'not closed under a running step');
select pg_temp.logout();
select ok(not exists (select 1 from migration.imports where step_ticket_hash = pg_temp.g('t')), 'the ticket itself is not stored');
select throws_ok($$ select pg_temp.as_worker('select migration.claim_step(''nope'')') $$, '42501', null, 'a made-up ticket is refused');
select is(pg_temp.as_worker(format('select migration.claim_step(%L)', pg_temp.g('t')))::jsonb #>> '{files,0,name}', '1.csv', 'the worker learns what to do');
select throws_ok($$ select pg_temp.as_worker(format('select migration.claim_step(%L)', pg_temp.g('t'))) $$, '42501', null, 'a ticket works once');
select pg_temp.put('run', pg_temp.as_worker(format('select migration.step_run(%L, %L)', pg_temp.g('t'), repeat('a', 64))));
select is((select tenant_id from migration.runs where id = pg_temp.g('run')::uuid), pg_temp.u('f0'), 'the shop comes from the import');
create function pg_temp.stage() returns void language plpgsql as $$
begin
  set local role migrator;
  insert into migration.stg_items (run_id, source_key, name, price) values (pg_temp.g('run')::uuid, 'i1', 'ชาเย็น', 3500);
  insert into migration.stg_members (run_id, source_key, name, phone, points) values (pg_temp.g('run')::uuid, 'm1', 'ทดสอบ ก', '+66812345678', 5);
  perform migration.mark_staged(pg_temp.g('run')::uuid, 'items', 1);
  perform migration.mark_staged(pg_temp.g('run')::uuid, 'members', 1);
  reset role;
end $$;
select pg_temp.stage();
select pg_temp.as_worker(format('select migration.end_step(%L, %L, true)', pg_temp.g('t'), '{"counts":{"items":{"created":1}},"errors":0}'));

select pg_temp.login('a0');
select is(pg_temp.import() ->> 'status', 'checked', 'checked');
select is(public.import_samples(pg_temp.g('i')::uuid) #>> '{members,0,1}', 'xxx-xxx-5678', 'sample phones are masked');
select is(public.import_samples(pg_temp.g('i')::uuid) #>> '{items,0,0}', 'ชาเย็น', 'sample dishes');
select throws_ok($$ select public.begin_import_step(pg_temp.g('i')::uuid, 'apply', 'items') $$, 'P0001', null, 'nothing goes in before the owner agrees');
select lives_ok($$ select public.ask_import_approval(pg_temp.g('i')::uuid) $$, 'ask the owner');
select throws_ok($$ select public.ask_import_approval(pg_temp.g('i')::uuid) $$, 'PT409', null, 'once per check');
select throws_ok($$ select public.approve_import(pg_temp.g('i')::uuid, (pg_temp.import() ->> 'checkedAt')::timestamptz) $$, 'PT404', null, 'the team cannot approve its own import');
select pg_temp.logout();

-- The owner.
select pg_temp.login('d0');
select is((select count(*)::int from public.notifications where user_id = pg_temp.u('d0') and kind = 'import.approval'), 1, 'the owner is told');
select is(public.owner_imports(pg_temp.u('f0')) #>> '{0,counts,items,created}', '1', 'and sees the counts');
select throws_ok($$ select public.approve_import(pg_temp.g('i')::uuid, now() - interval '1 hour') $$, 'PT409', null, 'not a preview other than the one on screen');
select lives_ok($$ select public.approve_import(pg_temp.g('i')::uuid, (public.owner_imports(pg_temp.u('f0')) #>> '{0,checkedAt}')::timestamptz) $$, 'approves the data, not the members');
select pg_temp.logout();
select pg_temp.login('d1');
select throws_ok($$ select public.owner_imports(pg_temp.u('f0')) $$, 'PT404', null, 'another shop''s owner sees nothing');
select pg_temp.logout();

-- A change after approval takes the approval away.
select pg_temp.login('a0');
select throws_ok($$ select public.begin_import_step(pg_temp.g('i')::uuid, 'apply', 'members') $$, 'P0001', null, 'members need their own yes');
select pg_temp.put('t', public.begin_import_step(pg_temp.g('i')::uuid, 'apply', 'items') ->> 'ticket');
select pg_temp.logout();
update public.support_grants set revoked_at = now() where id = pg_temp.u('10');
select throws_ok($$ select pg_temp.as_worker(format('select migration.claim_step(%L)', pg_temp.g('t'))) $$, '42501', null, 'access ended between the click and the work: refused');
select pg_temp.login('a0');
select throws_ok($$ select public.setup_imports(pg_temp.u('f0')) $$, 'PT403', null, 'and the page closes');
select is((select count(*)::int from storage.objects where bucket_id = 'shop-imports'), 0, 'and the files');
select pg_temp.logout();
update public.support_grants set revoked_at = null where id = pg_temp.u('10');
select pg_temp.login('a0');
select public.drop_import_step(pg_temp.g('i')::uuid);
select public.set_import_mapping(pg_temp.g('i')::uuid, '{"sheets":[]}');
select is(pg_temp.import() ->> 'approved', 'false', 'a new mapping needs a new approval');
select pg_temp.logout();

-- Check again, approve, apply, close.
select pg_temp.login('a0');
select pg_temp.put('t', public.begin_import_step(pg_temp.g('i')::uuid, 'check') ->> 'ticket');
select pg_temp.logout();
select pg_temp.as_worker(format('select migration.claim_step(%L)', pg_temp.g('t')));
select is(pg_temp.as_worker(format('select migration.step_run(%L, %L)', pg_temp.g('t'), repeat('a', 64))), pg_temp.g('run'), 'the same files keep the same run');
select pg_temp.as_worker(format('select migration.end_step(%L, %L, true)', pg_temp.g('t'), '{"counts":{}}'));
select pg_temp.login('a0');
select public.ask_import_approval(pg_temp.g('i')::uuid);
select pg_temp.logout();
select pg_temp.login('d0');
select public.approve_import(pg_temp.g('i')::uuid, (public.owner_imports(pg_temp.u('f0')) #>> '{0,checkedAt}')::timestamptz, true);
select pg_temp.logout();
select pg_temp.login('a0');
select pg_temp.put('t', public.begin_import_step(pg_temp.g('i')::uuid, 'apply', 'items') ->> 'ticket');
select pg_temp.logout();
select pg_temp.as_worker(format('select migration.claim_step(%L)', pg_temp.g('t')));
select is(pg_temp.as_worker(format('select migration.apply_run(%L, ''items'')', pg_temp.g('run')))::jsonb ->> 'created', '1', 'brought in');
select pg_temp.as_worker(format('select migration.end_step(%L)', pg_temp.g('t')));
select pg_temp.login('a0');
select throws_ok($$ select public.set_import_mapping(pg_temp.g('i')::uuid, '{}') $$, 'PT409', null, 'no changes once it has begun');
select is(public.close_import(pg_temp.g('i')::uuid) ->> 'status', 'done', 'closed');
select pg_temp.logout();
select is((select count(*)::int from migration.stg_members where run_id = pg_temp.g('run')::uuid), 0, 'names and phones are gone from staging');

-- Left alone for a week.
select pg_temp.login('a0');
select pg_temp.put('i', public.open_import(pg_temp.u('f0'), 'loyverse')::text);
select pg_temp.logout();
update migration.imports set updated_at = now() - interval '8 days' where id = pg_temp.g('i')::uuid;
select ok(pg_temp.g('f') in (select public.expire_imports()), 'the daily job is told which files to remove');
select is((select status from migration.imports where id = pg_temp.g('i')::uuid), 'cancelled', 'and ends what nobody touched');

-- The list a person picks a shop from.
select pg_temp.login('a0');
select ok(exists (select 1 from public.my_setup_shops() where tenant_id = pg_temp.u('f0') and access_until is not null), 'a shop that let me in is on my list, whoever set it up');
select ok(not exists (select 1 from public.my_setup_shops() where tenant_id = pg_temp.u('f1')), 'a shop that did not is not');
select pg_temp.login('c0');
select is((select count(*)::int from public.my_setup_shops()), 0, 'a grant alone, off the team, lists nothing');
select pg_temp.logout();
select matches(pg_get_functiondef('migration.apply_entity(uuid,uuid,text,uuid,text)'::regprocedure), 'analyze public.legacy_sales', 'sales are counted again before their lines are joined to them');

select * from finish();
rollback;
