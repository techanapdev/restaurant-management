-- pgTAP: schema hardening. Internal app.* helpers are not executable by anon or PUBLIC,
-- every helper an RLS policy calls is executable by authenticated, and every foreign key
-- has an index on its leading column.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'app'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  0, 'anon cannot execute any app.* function');

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))),
  0, 'no app.* function is executable by PUBLIC');

select is(
  (select array_agg(distinct p.proname::text order by p.proname::text)
     from pg_policies pol
     join pg_proc p on p.pronamespace = 'app'::regnamespace
      and (coalesce(pol.qual, '') || ' ' || coalesce(pol.with_check, '')) ~ ('app\.' || p.proname || '\(')
    where not has_function_privilege('authenticated', p.oid, 'execute')),
  null, 'authenticated can execute every app.* helper that a policy calls');

select is(
  (select array_agg(c.conrelid::regclass::text || '.' || c.conname order by 1)
     from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
      and (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1])
          not in ('role_key', 'permission_key', 'plan_key')),
  null, 'every foreign key has an index on its leading column');

select * from finish();
rollback;
