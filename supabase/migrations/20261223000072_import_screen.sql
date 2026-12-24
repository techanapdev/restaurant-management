-- The setup team's import screen (tools/migrator run as a worker, `migrate serve`).
--
-- An import is what a person works on: the files, their column choices, the last
-- preview. It leads to one migration.runs row, which keeps every rule it had:
-- applied only with the owner's approval, members approved separately, one
-- entity at a time, never twice.
--
-- Each step the worker does needs a one-time ticket. The database hands it to
-- the signed-in person after checking them, and checks them again when the
-- worker redeems it, so the worker does nothing on its own word or the web
-- server's. People never reach these tables directly.

alter table migration.runs drop constraint runs_source_system_check;
alter table migration.runs add constraint runs_source_system_check
  check (source_system in ('template-v1', 'loyverse', 'mapped-v1'));

create table migration.imports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  source_system text not null check (source_system in ('template-v1', 'loyverse', 'mapped-v1')),
  status text not null default 'draft' check (status in ('draft', 'checked', 'done', 'cancelled')),
  -- [{"path": storage path, "name": what the worker saves it as, "label": what the person called it}]
  files jsonb not null default '[]',
  mapping jsonb not null default '{}',
  -- Counts and problems by row. No names or phones: those stay in the staging tables.
  preview jsonb,
  checked_at timestamptz,
  asked_at timestamptz,
  run_id uuid references migration.runs (id) on delete set null,
  -- The step in progress, if any. The ticket itself is never stored.
  step text check (step in ('inspect', 'check', 'apply')),
  step_entity text,
  step_ticket_hash text,
  step_claimed boolean not null default false,
  step_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on migration.imports (tenant_id, created_at desc);
create index on migration.imports (created_by);
create index on migration.imports (run_id) where run_id is not null;
create unique index imports_one_open on migration.imports (tenant_id) where status in ('draft', 'checked');
create unique index imports_ticket on migration.imports (step_ticket_hash) where step_ticket_hash is not null;
alter table migration.imports enable row level security;
revoke all on migration.imports from public, anon, authenticated;
comment on table migration.imports is 'Imports worked on from the setup team''s screen. Reached only through functions.';

-- -----------------------------------------------------------------------------
-- Who may do what (internal)
-- -----------------------------------------------------------------------------
-- On our setup team (or the shop's partner) and let in by the owner right now.
create function migration.can_import(p_tenant uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_setup_team_for(p_tenant, p_user) and migration.active_grant(p_tenant, p_user) is not null
$$;

create function migration.assert_can_import(p_tenant uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or not app.is_setup_team_for(p_tenant, (select auth.uid())) then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  if migration.active_grant(p_tenant, (select auth.uid())) is null then
    raise exception 'เจ้าของร้านยังไม่ได้ให้สิทธิ์เข้าร้าน หรือสิทธิ์หมดอายุแล้ว' using errcode = 'PT403';
  end if;
end $$;

-- The caller's own import, locked. Another person's looks like none.
create function migration.my_import(p_import uuid, p_open boolean default true) returns migration.imports
language plpgsql security definer set search_path = '' as $$
declare i migration.imports;
begin
  select * into i from migration.imports where id = p_import and created_by = (select auth.uid()) for update;
  if i.id is null then
    raise exception 'ไม่พบงานนำเข้านี้' using errcode = 'PT404';
  end if;
  perform migration.assert_can_import(i.tenant_id);
  if p_open and i.status not in ('draft', 'checked') then
    raise exception 'งานนำเข้านี้ปิดไปแล้ว' using errcode = 'PT409';
  end if;
  if p_open and i.step_until > now() then
    raise exception 'กำลังทำงานขั้นก่อนหน้าอยู่ รอสักครู่' using errcode = 'PT409';
  end if;
  return i;
end $$;

create function migration.any_applied(p_run uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from migration.runs r, jsonb_each(r.entities) e where r.id = p_run and e.value ->> 'status' = 'applied')
$$;

-- What was checked no longer stands: the owner has to see the new preview.
create function migration.reopen(i migration.imports) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if migration.any_applied(i.run_id) then
    raise exception 'เริ่มนำเข้าไปแล้ว แก้ไฟล์ไม่ได้ ปิดงานนี้แล้วเริ่มงานใหม่ ข้อมูลเดิมจะไม่ซ้ำ' using errcode = 'PT409';
  end if;
  update migration.runs
     set approved_by = null, approved_at = null, members_approved_by = null, members_approved_at = null, updated_at = now()
   where id = i.run_id and status = 'open';
  update migration.imports
     set status = 'draft', preview = null, checked_at = null, asked_at = null, updated_at = now()
   where id = i.id;
end $$;

-- End an import: 'done' once something was brought in, else 'cancelled'. Names
-- and phones waiting in the staging tables go with it.
create function migration.end_import(i migration.imports) returns text
language plpgsql security definer set search_path = '' as $$
declare v_status text := case when migration.any_applied(i.run_id) then 'done' else 'cancelled' end;
begin
  if i.run_id is not null then
    perform migration.finish_run(i.run_id);
    update migration.runs set status = v_status where id = i.run_id and v_status = 'cancelled';
  end if;
  update migration.imports
     set status = v_status, step = null, step_entity = null, step_ticket_hash = null, step_until = null, updated_at = now()
   where id = i.id;
  return v_status;
end $$;

-- -----------------------------------------------------------------------------
-- Uploaded files: private, in <shop>/<import>/<random>.<csv|xlsx>. Only the
-- person working on the import reaches them, and only while the owner lets them in.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-imports', 'shop-imports', false, 20971520,
        array['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create function app.can_use_import_file(p_name text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(csv|xlsx)$'
     and exists (
       select 1 from migration.imports i
        where i.id = app.path_uuid(p_name, 2) and i.tenant_id = app.path_uuid(p_name, 1)
          and i.created_by = (select auth.uid())
          and migration.can_import(i.tenant_id, i.created_by)
          and (not p_write or (i.status in ('draft', 'checked') and (
            select count(*) from storage.objects o
             where o.bucket_id = 'shop-imports' and o.name like i.tenant_id || '/' || i.id || '/%') < 12)))
$$;
revoke all on function app.can_use_import_file(text, boolean) from public, anon;
grant execute on function app.can_use_import_file(text, boolean) to authenticated;

create policy "imports: own uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-imports' and app.can_use_import_file(name, true));
create policy "imports: own reads" on storage.objects for select to authenticated
  using (bucket_id = 'shop-imports' and app.can_use_import_file(name, false));
create policy "imports: own deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'shop-imports' and app.can_use_import_file(name, false));

-- -----------------------------------------------------------------------------
-- The setup person's side
-- -----------------------------------------------------------------------------
create function public.open_import(p_tenant uuid, p_source text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform migration.assert_can_import(p_tenant);
  insert into migration.imports (tenant_id, created_by, source_system)
  values (p_tenant, (select auth.uid()), p_source)
  on conflict (tenant_id) where status in ('draft', 'checked') do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'ร้านนี้มีงานนำเข้าที่ยังไม่ปิดอยู่' using errcode = 'PT409';
  end if;
  return v_id;
end $$;

-- Take note of what was uploaded. Returns the paths this import no longer uses.
create function public.set_import_files(p_import uuid, p_files jsonb) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  i migration.imports := migration.my_import(p_import);
  v_prefix text := i.tenant_id || '/' || i.id || '/';
begin
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 4 then
    raise exception 'เลือกไฟล์ 1 ถึง 4 ไฟล์';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_files) as f(path text, name text, label text)
     where f.path is null or f.path not like v_prefix || '%'
        or coalesce(f.name, '') !~ '^[a-z0-9_]{1,30}\.(csv|xlsx)$' or right(f.name, 4) <> right(f.path, 4)
        or coalesce(length(f.label), 0) not between 1 and 120
        or not exists (select 1 from storage.objects o where o.bucket_id = 'shop-imports' and o.name = f.path))
     or (select count(distinct f ->> 'name') + count(distinct f ->> 'path') from jsonb_array_elements(p_files) f) <> 2 * jsonb_array_length(p_files) then
    raise exception 'ไฟล์ไม่ถูกต้อง ลองอัปโหลดใหม่';
  end if;
  perform migration.reopen(i);
  update migration.imports set mapping = '{}', files = (
    select jsonb_agg(jsonb_build_object('path', f.path, 'name', f.name, 'label', f.label))
      from jsonb_to_recordset(p_files) as f(path text, name text, label text))
   where id = i.id;
  return query
    select o.name from storage.objects o
     where o.bucket_id = 'shop-imports' and o.name like v_prefix || '%'
       and o.name not in (select f ->> 'path' from jsonb_array_elements(p_files) f);
end $$;

create function public.set_import_mapping(p_import uuid, p_mapping jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare i migration.imports := migration.my_import(p_import);
begin
  if jsonb_typeof(p_mapping) is distinct from 'object' or length(p_mapping::text) > 100000 then
    raise exception 'การจับคู่ไม่ถูกต้อง';
  end if;
  perform migration.reopen(i);
  update migration.imports set mapping = p_mapping where id = i.id;
end $$;

-- Start one step. Returns the ticket for the worker and the files it will ask for.
create function public.begin_import_step(p_import uuid, p_step text, p_entity text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i migration.imports := migration.my_import(p_import);
  r migration.runs;
  v_ticket text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if p_step in ('inspect', 'check') then
    if jsonb_array_length(i.files) = 0 then raise exception 'ยังไม่ได้อัปโหลดไฟล์'; end if;
    if migration.any_applied(i.run_id) then
      raise exception 'เริ่มนำเข้าไปแล้ว ตรวจใหม่ไม่ได้' using errcode = 'PT409';
    end if;
  elsif p_step = 'apply' then
    select * into r from migration.runs where id = i.run_id;
    if i.status <> 'checked' or r.id is null then raise exception 'ตรวจข้อมูลก่อนนำเข้า'; end if;
    if r.approved_at is null then raise exception 'เจ้าของร้านยังไม่อนุมัติการนำเข้านี้'; end if;
    if p_entity = 'members' and r.members_approved_at is null then raise exception 'เจ้าของร้านยังไม่อนุมัติการนำเข้าสมาชิก'; end if;
    if p_entity is null or not r.entities ? p_entity then raise exception 'ไม่มีข้อมูลส่วนนี้'; end if;
  else
    raise exception 'ไม่รู้จักขั้นตอนนี้' using errcode = '22023';
  end if;
  if public.rate_limit_hit('import_step', (select auth.uid())::text, 120, 3600) > 0 then
    raise exception 'ทำรายการบ่อยเกินไป พักสักครู่แล้วลองใหม่' using errcode = 'PT429';
  end if;
  update migration.imports
     set step = p_step, step_entity = p_entity, step_claimed = false, step_until = now() + interval '6 minutes',
         step_ticket_hash = encode(extensions.digest(v_ticket, 'sha256'), 'hex'), updated_at = now()
   where id = i.id;
  return jsonb_build_object('ticket', v_ticket, 'paths',
    case when p_step = 'apply' then '[]'::jsonb else (select jsonb_agg(f -> 'path') from jsonb_array_elements(i.files) f) end);
end $$;

-- Let go of a step the worker never started (it was unreachable).
create function public.drop_import_step(p_import uuid) returns void
language sql security definer set search_path = '' as $$
  update migration.imports set step = null, step_entity = null, step_ticket_hash = null, step_until = null
   where id = p_import and created_by = (select auth.uid()) and not step_claimed
$$;

create function public.ask_import_approval(p_import uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i migration.imports := migration.my_import(p_import);
begin
  if i.status <> 'checked' then raise exception 'ตรวจข้อมูลก่อนขออนุมัติ'; end if;
  if i.asked_at is not null then raise exception 'ขออนุมัติไปแล้ว รอเจ้าของร้านตอบ' using errcode = 'PT409'; end if;
  if not exists (select 1 from public.tenants t where t.id = i.tenant_id and t.owner_user_id is not null) then
    raise exception 'ร้านนี้ยังไม่มีเจ้าของ ให้เจ้าของรับคำเชิญก่อน';
  end if;
  update migration.imports set asked_at = now(), updated_at = now() where id = i.id;
  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  select i.tenant_id, t.owner_user_id, 'import.approval', 'ขออนุมัตินำเข้าข้อมูลจาก POS เดิม',
         left(app.user_label(i.created_by), 80) || ' เตรียมข้อมูลไว้แล้ว ดูจำนวนและอนุมัติได้ที่หน้าทีมเซตอัป',
         '/t/' || i.tenant_id || '/support'
    from public.tenants t where t.id = i.tenant_id;
end $$;

-- Close an import. Another setup person with access may close one left behind.
create function public.close_import(p_import uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i migration.imports; v_status text;
begin
  select * into i from migration.imports where id = p_import for update;
  if i.id is null then raise exception 'ไม่พบงานนำเข้านี้' using errcode = 'PT404'; end if;
  perform migration.assert_can_import(i.tenant_id);
  if i.status not in ('draft', 'checked') then raise exception 'งานนำเข้านี้ปิดไปแล้ว' using errcode = 'PT409'; end if;
  if i.step_until > now() then raise exception 'กำลังทำงานขั้นก่อนหน้าอยู่ รอสักครู่' using errcode = 'PT409'; end if;
  v_status := migration.end_import(i);
  return jsonb_build_object('status', v_status, 'paths',
    coalesce((select jsonb_agg(o.name) from storage.objects o
      where o.bucket_id = 'shop-imports' and o.name like i.tenant_id || '/' || i.id || '/%'), '[]'));
end $$;

-- The screen: the shop, its branches, and its imports, newest first.
create function public.setup_imports(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform migration.assert_can_import(p_tenant);
  return jsonb_build_object(
    'shopName', (select t.name from public.tenants t where t.id = p_tenant),
    'accessUntil', (select g.expires_at from public.support_grants g where g.id = migration.active_grant(p_tenant, (select auth.uid()))),
    'branches', (select coalesce(jsonb_agg(jsonb_build_object('code', b.code, 'name', b.name) order by b.created_at), '[]')
                   from public.branches b where b.tenant_id = p_tenant and b.active),
    'imports', (select coalesce(jsonb_agg(q.j order by q.created_at desc), '[]') from (
      select i.created_at, jsonb_build_object(
        'id', i.id, 'source', i.source_system, 'status', i.status, 'createdAt', i.created_at,
        'mine', i.created_by = (select auth.uid()), 'by', app.user_label(i.created_by),
        'files', (select coalesce(jsonb_agg(f - 'path'), '[]') from jsonb_array_elements(i.files) f),
        'mapping', i.mapping, 'preview', i.preview, 'checkedAt', i.checked_at, 'askedAt', i.asked_at,
        'approved', r.approved_at is not null, 'membersApproved', r.members_approved_at is not null,
        'entities', coalesce(r.entities, '{}'), 'busy', coalesce(i.step_until > now(), false)) as j
        from migration.imports i left join migration.runs r on r.id = i.run_id
       where i.tenant_id = p_tenant order by i.created_at desc limit 20) q));
end $$;

-- A few rows as they will be brought in. Phones are masked.
create function public.import_samples(p_import uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i migration.imports := migration.my_import(p_import, false);
begin
  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(jsonb_build_array(q.name)), '[]') from (
      select c.name from migration.stg_categories c where c.run_id = i.run_id order by c.sort, c.source_key limit 5) q),
    'modifiers', (select coalesce(jsonb_agg(jsonb_build_array(q.name, q.options)), '[]') from (
      select g.name, (select string_agg(o.name, ', ' order by o.sort) from migration.stg_modifier_options o
                       where o.run_id = g.run_id and o.group_key = g.source_key) as options
        from migration.stg_modifier_groups g where g.run_id = i.run_id order by g.sort, g.source_key limit 5) q),
    'items', (select coalesce(jsonb_agg(jsonb_build_array(q.name, q.category, q.price)), '[]') from (
      select m.name, c.name as category, m.price from migration.stg_items m
        left join migration.stg_categories c on c.run_id = m.run_id and c.source_key = m.category_key
       where m.run_id = i.run_id order by m.sort, m.source_key limit 5) q),
    'tables', (select coalesce(jsonb_agg(jsonb_build_array(q.label, q.branch_code, q.zone, q.seats)), '[]') from (
      select t.label, t.branch_code, t.zone, t.seats from migration.stg_tables t
       where t.run_id = i.run_id order by t.src_row, t.source_key limit 5) q),
    'members', (select coalesce(jsonb_agg(jsonb_build_array(q.name, q.phone, q.points)), '[]') from (
      select m.name, 'xxx-xxx-' || right(m.phone, 4) as phone, m.points from migration.stg_members m
       where m.run_id = i.run_id order by m.src_row, m.source_key limit 5) q),
    'sales', (select coalesce(jsonb_agg(jsonb_build_array(q.bill_no, q.sold_at, q.total)), '[]') from (
      select s.bill_no, s.sold_at, s.total from migration.stg_sales s
       where s.run_id = i.run_id order by s.src_row, s.source_key limit 5) q));
end $$;

-- -----------------------------------------------------------------------------
-- The owner's side
-- -----------------------------------------------------------------------------
create function public.owner_imports(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tenants t where t.id = p_tenant and t.owner_user_id = (select auth.uid())) then
    raise exception 'ไม่พบร้านนี้' using errcode = 'PT404';
  end if;
  return (select coalesce(jsonb_agg(q.j order by q.asked_at desc), '[]') from (
    select i.asked_at, jsonb_build_object(
      'id', i.id, 'source', i.source_system, 'status', i.status, 'by', app.user_label(i.created_by),
      'askedAt', i.asked_at, 'checkedAt', i.checked_at,
      'counts', i.preview -> 'counts', 'errors', i.preview -> 'errors',
      'membersWithoutConsent', i.preview -> 'membersWithoutConsent',
      'approved', r.approved_at is not null, 'membersApproved', r.members_approved_at is not null,
      'entities', (select coalesce(jsonb_object_agg(e.key, e.value - 'result'), '{}') from jsonb_each(r.entities) e)) as j
      from migration.imports i join migration.runs r on r.id = i.run_id
     where i.tenant_id = p_tenant and i.asked_at is not null and i.status in ('checked', 'done')
     order by i.asked_at desc limit 10) q);
end $$;

-- p_checked_at is the preview the owner is looking at: a newer one is not approved by mistake.
create function public.approve_import(p_import uuid, p_checked_at timestamptz, p_members boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare i migration.imports;
begin
  select * into i from migration.imports where id = p_import for update;
  if i.id is null or not exists (
    select 1 from public.tenants t where t.id = i.tenant_id and t.owner_user_id = (select auth.uid())) then
    raise exception 'ไม่พบงานนำเข้านี้' using errcode = 'PT404';
  end if;
  if i.status <> 'checked' or i.asked_at is null or i.checked_at is distinct from p_checked_at then
    raise exception 'ข้อมูลชุดนี้ถูกแก้ไปแล้ว โหลดหน้าใหม่แล้วดูอีกครั้ง' using errcode = 'PT409';
  end if;
  perform public.approve_migration_run(i.run_id, coalesce(p_members, false));
  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  values (i.tenant_id, i.created_by, 'import.approved', 'เจ้าของร้านอนุมัติการนำเข้าแล้ว',
          case when p_members then 'รวมข้อมูลสมาชิก' else 'ยังไม่รวมข้อมูลสมาชิก' end,
          '/setup/import/' || i.tenant_id);
end $$;

-- -----------------------------------------------------------------------------
-- The worker's side (role `migrator`): everything goes by the ticket.
-- -----------------------------------------------------------------------------
-- Redeem a ticket, once. Checks the person again: access may have just ended.
create function migration.claim_step(p_ticket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i migration.imports;
begin
  update migration.imports set step_claimed = true
   where step_ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex')
     and not step_claimed and step_until > now() and status in ('draft', 'checked')
  returning * into i;
  if i.id is null or not migration.can_import(i.tenant_id, i.created_by) then
    raise exception 'this ticket is not valid' using errcode = '42501';
  end if;
  return jsonb_build_object('step', i.step, 'entity', i.step_entity, 'source', i.source_system,
    'files', i.files, 'mapping', i.mapping, 'run', i.run_id);
end $$;

-- The import whose claimed step this ticket belongs to (internal).
create function migration.by_ticket(p_ticket text) returns migration.imports
language plpgsql security definer set search_path = '' as $$
declare i migration.imports;
begin
  select * into i from migration.imports
   where step_ticket_hash = encode(extensions.digest(p_ticket, 'sha256'), 'hex') and step_claimed for update;
  if i.id is null then raise exception 'this ticket is not valid' using errcode = '42501'; end if;
  return i;
end $$;

-- The run to stage this check into: the same one for the same files.
create function migration.step_run(p_ticket text, p_file_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i migration.imports := migration.by_ticket(p_ticket); v_run uuid;
begin
  if i.step <> 'check' or not migration.can_import(i.tenant_id, i.created_by) then
    raise exception 'this ticket is not valid' using errcode = '42501';
  end if;
  perform migration.reopen(i);
  select r.id into v_run from migration.runs r where r.id = i.run_id and r.status = 'open' and r.file_hash = p_file_hash;
  if v_run is null then
    if i.run_id is not null then
      perform migration.finish_run(i.run_id);
      update migration.runs set status = 'cancelled' where id = i.run_id;
    end if;
    insert into migration.runs (tenant_id, source_system, file_hash, created_by)
    values (i.tenant_id, i.source_system, p_file_hash, i.created_by) returning id into v_run;
    update migration.imports set run_id = v_run where id = i.id;
  end if;
  return v_run;
end $$;

-- p_preview is set by a check; p_ready says it can go to the owner.
create function migration.end_step(p_ticket text, p_preview jsonb default null, p_ready boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare i migration.imports := migration.by_ticket(p_ticket);
begin
  update migration.imports
     set step = null, step_entity = null, step_ticket_hash = null, step_until = null, step_claimed = false,
         preview = case when i.step = 'check' then coalesce(p_preview, preview) else preview end,
         status = case when i.step = 'check' and p_ready then 'checked' else status end,
         checked_at = case when i.step = 'check' and p_ready then now() else checked_at end,
         updated_at = now()
   where id = i.id;
end $$;

-- -----------------------------------------------------------------------------
-- Daily clean-up (service role): end what nobody touched for 7 days, and name
-- the files to remove (Storage deletes only through its own API).
-- -----------------------------------------------------------------------------
create function public.expire_imports() returns setof text
language plpgsql security definer set search_path = '' as $$
declare i migration.imports;
begin
  for i in select * from migration.imports
            where status in ('draft', 'checked') and updated_at < now() - interval '7 days'
              and coalesce(step_until, '-infinity') < now() for update skip locked loop
    perform migration.end_import(i);
  end loop;
  return query
    select o.name from storage.objects o
     where o.bucket_id = 'shop-imports'
       and not exists (select 1 from migration.imports m
                        where m.id = app.path_uuid(o.name, 2) and m.status in ('draft', 'checked'))
     order by o.created_at limit 500;
end $$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.oid in (
              'migration.can_import(uuid, uuid)'::regprocedure, 'migration.assert_can_import(uuid)'::regprocedure,
              'migration.my_import(uuid, boolean)'::regprocedure, 'migration.any_applied(uuid)'::regprocedure,
              'migration.reopen(migration.imports)'::regprocedure, 'migration.end_import(migration.imports)'::regprocedure,
              'migration.by_ticket(text)'::regprocedure, 'migration.claim_step(text)'::regprocedure,
              'migration.step_run(text, text)'::regprocedure, 'migration.end_step(text, jsonb, boolean)'::regprocedure,
              'public.open_import(uuid, text)'::regprocedure, 'public.set_import_files(uuid, jsonb)'::regprocedure,
              'public.set_import_mapping(uuid, jsonb)'::regprocedure, 'public.begin_import_step(uuid, text, text)'::regprocedure,
              'public.drop_import_step(uuid)'::regprocedure, 'public.ask_import_approval(uuid)'::regprocedure,
              'public.close_import(uuid)'::regprocedure, 'public.setup_imports(uuid)'::regprocedure,
              'public.import_samples(uuid)'::regprocedure, 'public.owner_imports(uuid)'::regprocedure,
              'public.approve_import(uuid, timestamptz, boolean)'::regprocedure, 'public.expire_imports()'::regprocedure) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'migration.%' then
      execute format('revoke all on function %s from service_role', f);
    elsif f::text not like '%expire_imports%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
grant execute on function migration.claim_step(text), migration.step_run(text, text), migration.end_step(text, jsonb, boolean) to migrator;
grant execute on function public.expire_imports() to service_role;

-- -----------------------------------------------------------------------------
-- apply_entity: as before, plus `analyze public.legacy_sales` between a shop's
-- sales and their lines. Without it Postgres still thinks the shop has no sales
-- once another shop has some, and reads every staged line once per sale: a file
-- of 6,000 sales ran for more than five minutes.
-- -----------------------------------------------------------------------------
create or replace function migration.apply_entity(p_run uuid, p_tenant uuid, p_sys text, p_actor uuid, p_entity text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c int[] := array[0, 0, 0, 0];
  c2 int[];
  n int := 0;
  v_count int;
  v_rejects jsonb := '[]';
begin
  if p_entity = 'categories' then
    update migration.stg_categories x set target_id = migration.ref_id(p_tenant, p_sys, 'category', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_categories;
    c := migration.upsert(p_run, p_tenant, p_sys, 'category', 'stg_categories', 'menu_categories',
      'md5(jsonb_build_array(t.name, t.sort)::text)', 'md5(jsonb_build_array(x.name, x.sort)::text)',
      'name = x.name, sort = x.sort', 'name, sort', 'x.name, x.sort');

  elsif p_entity = 'modifiers' then
    update migration.stg_modifier_groups x set target_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_modifier_groups;
    c := migration.upsert(p_run, p_tenant, p_sys, 'modifier_group', 'stg_modifier_groups', 'modifier_groups',
      'md5(jsonb_build_array(t.name, t.min_select, t.max_select, t.sort)::text)',
      'md5(jsonb_build_array(x.name, x.min_select, x.max_select, x.sort)::text)',
      'name = x.name, min_select = x.min_select, max_select = x.max_select, sort = x.sort',
      'name, min_select, max_select, sort', 'x.name, x.min_select, x.max_select, x.sort');

    update migration.stg_modifier_options x
       set target_id = migration.ref_id(p_tenant, p_sys, 'modifier_option', x.source_key),
           group_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.group_key)
     where x.run_id = p_run;
    update migration.stg_modifier_options x set group_id = null
     where x.run_id = p_run and not exists (
       select 1 from public.modifier_groups g where g.id = x.group_id and g.tenant_id = p_tenant);
    analyze migration.stg_modifier_options;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'ไม่พบกลุ่มตัวเลือก ' || x.group_key)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_modifier_options x where x.run_id = p_run and x.group_id is null;
    c2 := migration.upsert(p_run, p_tenant, p_sys, 'modifier_option', 'stg_modifier_options', 'modifier_options',
      'md5(jsonb_build_array(t.name, round(t.price_delta, 2), t.sort)::text)',
      'md5(jsonb_build_array(x.name, round(x.price_delta / 100.0, 2), x.sort)::text)',
      'name = x.name, price_delta = round(x.price_delta / 100.0, 2), sort = x.sort',
      'group_id, name, price_delta, sort', 'x.group_id, x.name, round(x.price_delta / 100.0, 2), x.sort',
      'x.group_id is not null');
    c := array[c[1] + c2[1], c[2] + c2[2], c[3] + c2[3], c[4] + c2[4]];

  elsif p_entity = 'items' then
    update migration.stg_items x
       set target_id = migration.ref_id(p_tenant, p_sys, 'item', x.source_key),
           category_id = case when x.category_key is not null then migration.ref_id(p_tenant, p_sys, 'category', x.category_key) end
     where x.run_id = p_run;
    update migration.stg_items x set category_id = null
     where x.run_id = p_run and x.category_id is not null and not exists (
       select 1 from public.menu_categories k where k.id = x.category_id and k.tenant_id = p_tenant);
    analyze migration.stg_items;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'ไม่พบหมวด ' || x.category_key)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_items x where x.run_id = p_run and x.category_key is not null and x.category_id is null;
    c := migration.upsert(p_run, p_tenant, p_sys, 'item', 'stg_items', 'menu_items',
      'md5(jsonb_build_array(t.name, t.description, round(t.price, 2), t.category_id, t.active)::text)',
      'md5(jsonb_build_array(x.name, x.description, round(x.price / 100.0, 2), x.category_id, x.available)::text)',
      'name = x.name, description = x.description, price = round(x.price / 100.0, 2), category_id = x.category_id, active = x.available',
      'category_id, name, description, price, active, sort, attributes',
      $v$x.category_id, x.name, x.description, round(x.price / 100.0, 2), x.available, x.sort,
         case when x.sku is null then '{}'::jsonb else jsonb_build_object('sku', x.sku) end$v$,
      '(x.category_key is null or x.category_id is not null)');

    -- Branch prices: the file is the source of truth for imported overrides.
    update migration.stg_item_prices x
       set item_id = migration.ref_id(p_tenant, p_sys, 'item', x.item_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    update migration.stg_item_prices x set item_id = null
     where x.run_id = p_run and not exists (
       select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant);
    select v_rejects || coalesce(jsonb_agg(jsonb_build_object('key', x.item_key, 'reason', 'ไม่พบสาขา ' || x.branch_code)), '[]'),
           n + count(*)
      into v_rejects, n
      from migration.stg_item_prices x where x.run_id = p_run and x.branch_id is null;
    insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price, available)
    select p_tenant, x.branch_id, x.item_id, round(x.price / 100.0, 2), x.available
      from migration.stg_item_prices x
     where x.run_id = p_run and x.branch_id is not null and x.item_id is not null
    on conflict (branch_id, menu_item_id) do update set price = excluded.price, available = excluded.available;

    update migration.stg_item_modifiers x
       set item_id = migration.ref_id(p_tenant, p_sys, 'item', x.item_key),
           group_id = migration.ref_id(p_tenant, p_sys, 'modifier_group', x.group_key)
     where x.run_id = p_run;
    update migration.stg_item_modifiers x
       set item_id = case when exists (select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant) then x.item_id end,
           group_id = case when exists (select 1 from public.modifier_groups g where g.id = x.group_id and g.tenant_id = p_tenant) then x.group_id end
     where x.run_id = p_run;
    insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id, sort)
    select p_tenant, x.item_id, x.group_id, x.sort
      from migration.stg_item_modifiers x
     where x.run_id = p_run and x.item_id is not null and x.group_id is not null
    on conflict do nothing;

  elsif p_entity = 'tables' then
    update migration.stg_tables x
       set target_id = migration.ref_id(p_tenant, p_sys, 'table', x.source_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    analyze migration.stg_tables;
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason',
             case when x.branch_id is null then 'ไม่พบสาขา ' || x.branch_code
                  else 'สาขานี้มีโต๊ะชื่อ ' || x.label || ' อยู่แล้ว' end)), '[]'), count(*)
      into v_rejects, n
      from migration.stg_tables x
     where x.run_id = p_run and (x.branch_id is null or exists (
       select 1 from public.dining_tables d where d.branch_id = x.branch_id and d.label = x.label and d.id <> x.target_id));
    c := migration.upsert(p_run, p_tenant, p_sys, 'table', 'stg_tables', 'dining_tables',
      'md5(jsonb_build_array(t.label, t.zone, t.seats)::text)', 'md5(jsonb_build_array(x.label, x.zone, x.seats)::text)',
      'label = x.label, zone = x.zone, seats = x.seats', 'branch_id, label, zone, seats', 'x.branch_id, x.label, x.zone, x.seats',
      'x.branch_id is not null and not exists (select 1 from public.dining_tables o
         where o.branch_id = x.branch_id and o.label = x.label and o.id <> x.target_id)');

  elsif p_entity = 'members' then
    update migration.stg_members x set target_id = migration.ref_id(p_tenant, p_sys, 'member', x.source_key)
     where x.run_id = p_run;
    analyze migration.stg_members;
    -- A phone already used by another member of this shop (e.g. via LINE) is not merged.
    select coalesce(jsonb_agg(jsonb_build_object('key', x.source_key, 'reason', 'เบอร์นี้เป็นสมาชิกในระบบอยู่แล้ว')), '[]'), count(*)
      into v_rejects, n
      from migration.stg_members x
     where x.run_id = p_run and exists (
       select 1 from public.customers o where o.tenant_id = p_tenant and o.phone = x.phone and o.id <> x.target_id);

    -- Points follow the latest file (final delta run); every change goes through the ledger.
    insert into public.points_ledger (tenant_id, customer_id, delta, kind, note, created_by)
    select p_tenant, k.id, x.points - k.points, 'adjust', 'ยอดแต้มจากระบบเดิม', p_actor
      from migration.stg_members x join public.customers k on k.id = x.target_id and k.tenant_id = p_tenant
     where x.run_id = p_run and x.points <> k.points;
    update public.customers k set points = x.points
      from migration.stg_members x
     where x.run_id = p_run and k.id = x.target_id and k.tenant_id = p_tenant and x.points <> k.points;

    c := migration.upsert(p_run, p_tenant, p_sys, 'member', 'stg_members', 'customers',
      'md5(jsonb_build_array(t.display_name, t.phone)::text)', 'md5(jsonb_build_array(x.name, x.phone)::text)',
      'display_name = x.name, phone = x.phone',
      'display_name, phone, points, imported_from, marketing_consent_at',
      format('x.name, x.phone, x.points, %L, x.consent_at', p_sys),
      'not exists (select 1 from public.customers o where o.tenant_id = $2 and o.phone = x.phone and o.id <> x.target_id)');

    insert into public.points_ledger (tenant_id, customer_id, delta, kind, note, created_by)
    select p_tenant, k.id, k.points, 'adjust', 'ยอดแต้มยกมาจากระบบเดิม', p_actor
      from migration.stg_members x join public.customers k on k.id = x.target_id and k.tenant_id = p_tenant
     where x.run_id = p_run and k.points > 0
       and not exists (select 1 from public.points_ledger l where l.customer_id = k.id);

  else -- sales: history only, never changed once imported
    update migration.stg_sales x
       set target_id = migration.ref_id(p_tenant, p_sys, 'sale', x.source_key),
           branch_id = (select b.id from public.branches b where b.tenant_id = p_tenant and b.code = x.branch_code)
     where x.run_id = p_run;
    analyze migration.stg_sales;
    select coalesce(jsonb_agg(jsonb_build_object('key', q.source_key, 'reason', 'ไม่พบสาขา ' || q.branch_code)), '[]')
      into v_rejects
      from (select x.source_key, x.branch_code from migration.stg_sales x
             where x.run_id = p_run and x.branch_id is null limit 200) q;
    select count(*) into n from migration.stg_sales x where x.run_id = p_run and x.branch_id is null;

    insert into public.legacy_sales (id, tenant_id, branch_id, source_system, bill_no, sold_at, subtotal, discount,
                                     service_charge, vat, total, payment_method, status, run_id)
    select x.target_id, p_tenant, x.branch_id, p_sys, x.bill_no, x.sold_at,
           round(x.subtotal / 100.0, 2), round(x.discount / 100.0, 2), round(x.service_charge / 100.0, 2),
           round(x.vat / 100.0, 2), round(x.total / 100.0, 2), x.payment_method, x.status, p_run
      from migration.stg_sales x
     where x.run_id = p_run and x.branch_id is not null
    on conflict (id) do nothing;
    get diagnostics v_count = row_count;
    c[1] := v_count;
    select count(*)::int - v_count - n into v_count from migration.stg_sales x where x.run_id = p_run;
    c[3] := v_count;
    analyze public.legacy_sales;

    update migration.stg_sale_lines x
       set sale_id = migration.ref_id(p_tenant, p_sys, 'sale', x.sale_key),
           item_id = case when x.item_key is not null then migration.ref_id(p_tenant, p_sys, 'item', x.item_key) end
     where x.run_id = p_run;
    update migration.stg_sale_lines x set item_id = null
     where x.run_id = p_run and x.item_id is not null and not exists (
       select 1 from public.menu_items m where m.id = x.item_id and m.tenant_id = p_tenant);
    analyze migration.stg_sale_lines;
    insert into public.legacy_sale_lines (sale_id, line_no, tenant_id, branch_id, menu_item_id, name, qty, unit_price, amount)
    select s.id, x.line_no, p_tenant, s.branch_id, x.item_id, x.name, x.qty,
           round(x.unit_price / 100.0, 2), round(x.amount / 100.0, 2)
      from migration.stg_sale_lines x
      join public.legacy_sales s on s.id = x.sale_id and s.tenant_id = p_tenant
     where x.run_id = p_run
    on conflict (sale_id, line_no) do nothing;
  end if;

  return jsonb_build_object(
    'entity', p_entity, 'created', c[1], 'updated', c[2], 'unchanged', c[3], 'kept_edits', c[4],
    'rejected', coalesce(n, 0),
    'rejects', (select coalesce(jsonb_agg(e), '[]') from (select e from jsonb_array_elements(v_rejects) e limit 200) q));
end $$;

-- -----------------------------------------------------------------------------
-- my_setup_shops: as before, plus shops someone else set up (or that signed up
-- by themselves) whose owner let this person in: their data is imported too.
-- -----------------------------------------------------------------------------
create or replace function public.my_setup_shops()
returns table (
  tenant_id uuid, tenant_name text, status public.tenant_status, business_type public.business_type,
  owner_email text, invitation_token uuid, invitation_status text, access_until timestamptz,
  invitation_expires_at timestamptz, can_reissue boolean, partner_name text, access_request text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.status, t.business_type, coalesce(i.email::text, ''),
         case when s.state = 'open' then i.token end, s.state,
         (select max(g.expires_at) from public.support_grants g
           where g.tenant_id = t.id and g.user_id = (select auth.uid())
             and g.revoked_at is null and g.expires_at > now() and app.is_setup_team_for(t.id, g.user_id)),
         case when s.state <> 'accepted' then i.expires_at end,
         s.state <> 'accepted' and app.can_reissue_owner_invite(t.id),
         p.name,
         (select q.status from public.support_access_requests q
           where q.tenant_id = t.id and q.user_id = (select auth.uid()) order by q.created_at desc, q.id limit 1)
    from public.tenants t
    left join public.partners p on p.id = t.sold_by_partner_id and t.managed_by = 'partner'
    left join lateral (select * from public.tenant_invitations x
                        where x.tenant_id = t.id and x.role_key = 'owner'
                        order by x.accepted_at is not null desc, x.created_at desc, x.id limit 1) i on true
    cross join lateral (select case when t.owner_user_id is not null or i.accepted_at is not null then 'accepted'
                                    when i.expires_at > now() then 'open' else 'expired' end as state) s
   where (i.setup_user_id = (select auth.uid()) and app.is_setup_team_for(t.id, i.setup_user_id))
      or (t.managed_by = 'partner' and t.sold_by_partner_id in (select app.my_partner_ids()))
      or (t.owner_user_id is null and (select app.is_platform_admin()))
      or exists (select 1 from public.support_grants g
                  where g.tenant_id = t.id and g.user_id = (select auth.uid())
                    and g.revoked_at is null and g.expires_at > now() and app.is_setup_team_for(t.id, g.user_id))
   order by t.created_at desc, t.id
$$;
