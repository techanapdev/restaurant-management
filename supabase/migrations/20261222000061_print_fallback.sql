-- When a slip does not print: move it to a backup printer, tell the branch, and let staff print it again.
--
--  * A printer (a station's, or the receipt printer) can name a backup in the same branch. A job whose
--    tries on its own printer were reported failed (3 tries, or 25 s) moves there, once: a backup of a
--    backup is never followed, so A -> B -> A cannot loop. Day-close reports hold sales totals and test
--    pages are about one printer, so neither moves by itself.
--  * A job a bridge is holding is never moved. Its lease (2 minutes) must run out first, as before; the
--    slip then says it may be a repeat, because that bridge may have printed it without telling us.
--  * Staff alerts are worked out when they are read, so they appear even with no bridge alive. They carry
--    names and times only: never the slip, an amount or a day-close report.
--  * Marks on slips are added when a bridge collects the job, so bridges already installed print them.

-- -----------------------------------------------------------------------------
-- Columns
-- -----------------------------------------------------------------------------
alter table public.kitchen_stations
  add constraint kitchen_stations_id_branch_tenant_key unique (id, branch_id, tenant_id),
  add column backup_station_id uuid,
  add column backup_receipt boolean not null default false,
  add constraint kitchen_stations_backup_not_self check (backup_station_id <> id),
  add constraint kitchen_stations_one_backup check (not (backup_receipt and backup_station_id is not null)),
  add constraint kitchen_stations_backup_fkey foreign key (backup_station_id, branch_id, tenant_id)
    references public.kitchen_stations (id, branch_id, tenant_id) on delete set null (backup_station_id);
create index on public.kitchen_stations (backup_station_id) where backup_station_id is not null;

alter table public.branches
  add column receipt_backup_station_id uuid,
  add constraint branches_receipt_backup_fkey foreign key (receipt_backup_station_id, id, tenant_id)
    references public.kitchen_stations (id, branch_id, tenant_id) on delete set null (receipt_backup_station_id);
create index on public.branches (receipt_backup_station_id) where receipt_backup_station_id is not null;

alter table public.print_jobs
  -- When it was last put in the queue: at first, on a move, and on each reprint.
  add column queued_at       timestamptz,
  add column claimed_by      uuid references public.print_bridges (id) on delete set null,
  -- The printer it was meant for, while it is on another one; when it moved there by itself.
  add column moved_from      jsonb,
  add column auto_moved_at   timestamptz,
  -- An earlier copy may be on paper already.
  add column may_repeat      boolean not null default false,
  add column acknowledged_at timestamptz,
  add column acknowledged_by uuid references auth.users (id) on delete set null;
-- Old jobs keep their age: nothing from before this migration becomes new again.
update public.print_jobs set queued_at = created_at;
alter table public.print_jobs alter column queued_at set default now(), alter column queued_at set not null;
create index on public.print_jobs (claimed_by) where claimed_by is not null;
create index on public.print_jobs (acknowledged_by) where acknowledged_by is not null;
create index on public.print_jobs (branch_id, auto_moved_at) where auto_moved_at is not null;

-- -----------------------------------------------------------------------------
-- Printers and their backups. A printer's key is its station's id, or 'receipt'.
-- -----------------------------------------------------------------------------
create or replace function app.branch_printer(p_branch uuid, p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p.printer || jsonb_build_object('name', p.name, 'key', p_key)
    from (select b.receipt_printer as printer, 'ใบเสร็จ' as name from public.branches b
           where p_key = 'receipt' and b.id = p_branch
          union all
          select s.printer, s.name from public.kitchen_stations s
           where s.id::text = p_key and s.branch_id = p_branch) p
   where p.printer ->> 'host' is not null
$$;

create or replace function app.print_job_key(j public.print_jobs) returns text
language sql immutable set search_path = '' as $$
  select coalesce(j.target ->> 'key', case when j.kind in ('receipt', 'z_report') then 'receipt' end)
$$;

-- Can `p_to` print what was laid out for `p_from`? Receipts arrive as finished lines, so they need paper
-- at least as wide; kitchen tickets are laid out for whichever printer they go to.
create or replace function app.paper_fits(p_kind text, p_from jsonb, p_to jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind = 'kitchen'
      or coalesce((p_to ->> 'width')::int, 80) >= coalesce((p_from ->> 'width')::int, 80)
$$;

create or replace function app.same_printer(a jsonb, b jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select lower(a ->> 'host') = lower(b ->> 'host')
     and coalesce((a ->> 'port')::int, 9100) = coalesce((b ->> 'port')::int, 9100)
$$;

-- Where this job goes when its own printer fails; null when there is no backup that can take it.
create or replace function app.backup_printer(j public.print_jobs) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_key    text := app.print_job_key(j);
  v_backup jsonb;
begin
  if j.kind not in ('kitchen', 'receipt') or v_key is null then return null; end if;
  if v_key = 'receipt' then
    select app.branch_printer(b.id, b.receipt_backup_station_id::text) into v_backup
      from public.branches b where b.id = j.branch_id;
  else
    select app.branch_printer(s.branch_id, case when s.backup_receipt then 'receipt' else s.backup_station_id::text end) into v_backup
      from public.kitchen_stations s where s.id::text = v_key and s.branch_id = j.branch_id;
  end if;
  -- Two stations may share one printer: that is no backup.
  if v_backup is null or app.same_printer(v_backup, j.target) or not app.paper_fits(j.kind, j.target, v_backup) then
    return null;
  end if;
  return v_backup;
end $$;

-- Set (or with null, remove) a printer's backup.
create or replace function public.set_printer_backup(p_branch uuid, p_printer text, p_backup text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from jsonb;
  v_to   jsonb;
begin
  perform app.assert_branch_settings(p_branch);
  if p_backup is not null then
    v_from := app.branch_printer(p_branch, p_printer);
    v_to := app.branch_printer(p_branch, p_backup);
    if v_from is null or v_to is null then
      raise exception 'ตั้ง IP ของเครื่องพิมพ์ทั้งสองเครื่องก่อน' using errcode = 'P0001';
    end if;
    if p_printer = p_backup or app.same_printer(v_from, v_to) then
      raise exception 'เครื่องสำรองต้องเป็นคนละเครื่องกับเครื่องหลัก' using errcode = 'P0001';
    end if;
    if p_printer = 'receipt' and not app.paper_fits('receipt', v_from, v_to) then
      raise exception 'กระดาษของเครื่องสำรองแคบกว่าใบเสร็จ' using errcode = 'P0001';
    end if;
  end if;

  if p_printer = 'receipt' then
    update public.branches set receipt_backup_station_id = p_backup::uuid where id = p_branch;
  else
    update public.kitchen_stations
       set backup_receipt = coalesce(p_backup = 'receipt', false),
           backup_station_id = case when p_backup <> 'receipt' then p_backup::uuid end
     where id::text = p_printer and branch_id = p_branch;
    if not found then raise exception 'ไม่พบเครื่องพิมพ์' using errcode = 'PT404'; end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Queuing and the bridge
-- -----------------------------------------------------------------------------

-- Same as before; the target also says which printer it is.
create or replace function app.enqueue_kitchen_jobs(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o       public.orders;
  v_where text;
  v_first text;
begin
  select * into o from public.orders where id = p_order;
  if not found or not app.has_print_bridge(o.branch_id) then return; end if;

  -- "โต๊ะ T1" for a table; the counter label without its "#ref" (the ticket prints the ref itself).
  select coalesce(
           (select 'โต๊ะ ' || s.label from public.table_sessions s
             where s.id = o.session_id and exists (select 1 from public.table_session_tables t where t.session_id = s.id)),
           split_part(app.counter_label(o.channel, o.id), ' #', 1))
    into v_where;
  select key into v_first from public.kitchen_stations where branch_id = o.branch_id order by name, key limit 1;

  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, order_id)
  select o.tenant_id, o.branch_id, 'kitchen',
         st.printer || jsonb_build_object('name', st.name, 'key', st.id),
         jsonb_build_object(
           'station', st.name,
           'where', v_where,
           'orderRef', upper(right(replace(o.id::text, '-', ''), 4)),
           'at', o.created_at,
           'note', o.note,
           'items', jsonb_agg(jsonb_build_object('qty', i.qty, 'name', i.name, 'note', i.note) order by i.created_at, i.id)),
         o.id
    from public.order_items i
    join public.kitchen_stations st
      on st.branch_id = o.branch_id and st.key = coalesce(
           (select k.key from public.kitchen_stations k where k.branch_id = o.branch_id and k.key = i.station_key), v_first)
   where i.order_id = o.id and st.output in ('printer', 'both') and st.printer ->> 'host' is not null
   group by st.id, st.name, st.printer;
end $$;

-- What the bridge prints: the slip, saying whose it is when it comes out of another printer, and that it
-- may be a repeat. Written into fields every bridge version prints.
create or replace function app.print_payload(j public.print_jobs) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when j.kind = 'kitchen' then j.payload || jsonb_build_object('station',
           case when j.moved_from is not null then 'สำรองจาก: ' else '' end || (j.payload ->> 'station')
           || case when j.may_repeat then ' (อาจซ้ำ)' else '' end)
    when j.kind = 'receipt' and j.moved_from is not null then
      j.payload || jsonb_build_object('text', 'สำรองจาก: ' || (j.moved_from ->> 'name') || E'\n' || (j.payload ->> 'text'))
    else j.payload end
$$;

-- Same hand-out rules as before (5 s x tries between tries, 2 minutes' lease). A job staff dealt with by
-- hand is not handed out; one whose lease ran out may be on paper already.
create or replace function public.bridge_claim_jobs(p_token text, p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  br  public.print_bridges := app.bridge_by_token(p_token);
  out jsonb;
begin
  with picked as (
    select id from public.print_jobs
     where branch_id = br.branch_id
       and ((status = 'queued' and (claimed_at is null or claimed_at < now() - make_interval(secs => 5 * attempts)))
            or (status = 'printing' and claimed_at < now() - interval '2 minutes'))
       and acknowledged_at is null
       and queued_at > now() - interval '1 day'
     order by created_at
     limit least(greatest(coalesce(p_limit, 10), 1), 50)
     for update skip locked
  ), upd as (
    update public.print_jobs j
       set status = 'printing', attempts = j.attempts + 1, claimed_at = now(), claimed_by = br.id,
           may_repeat = j.may_repeat or j.status = 'printing'
      from picked where j.id = picked.id
    returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'target', u.target,
                                               'payload', app.print_payload(u::public.print_jobs))
                            order by u.created_at), '[]') into out from upd u;
  return out;
end $$;

-- A result counts only from the bridge holding the job, so a late answer cannot disturb a newer try.
create or replace function public.bridge_finish_job(p_token text, p_job uuid, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  br       public.print_bridges := app.bridge_by_token(p_token);
  j        public.print_jobs;
  v_backup jsonb;
begin
  select * into j from public.print_jobs
   where id = p_job and branch_id = br.branch_id and status = 'printing' and coalesce(claimed_by, br.id) = br.id
   for update;
  if not found then return; end if;

  if p_ok then
    update public.print_jobs set status = 'done', error = null, printed_at = now() where id = j.id;
    return;
  end if;

  if j.auto_moved_at is null and j.moved_from is null
     and (j.attempts >= 3 or j.queued_at <= now() - interval '25 seconds') then
    v_backup := app.backup_printer(j);
  end if;
  if v_backup is not null then
    update public.print_jobs
       set status = 'queued', target = v_backup, moved_from = j.target, auto_moved_at = now(), queued_at = now(),
           attempts = 0, claimed_at = null, claimed_by = null, error = left(p_error, 300)
     where id = j.id;
  else
    update public.print_jobs
       set status = case when j.attempts >= 8 then 'failed' else 'queued' end::public.print_job_status,
           error = left(p_error, 300)
     where id = j.id;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Alerts and what staff can do about them
-- -----------------------------------------------------------------------------

-- Kitchen tickets: people who cook or take orders. Receipts: people who settle bills, for bills they may
-- still see (migration 57). Managers (branch.settings) both, and only they the other kinds.
create or replace function app.can_handle_print(j public.print_jobs) returns boolean
language sql stable security definer set search_path = '' as $$
  select case j.kind
    when 'kitchen' then app.can_at(j.tenant_id, j.branch_id, 'kitchen.update')
                     or app.can_at(j.tenant_id, j.branch_id, 'order.write')
                     or app.can_at(j.tenant_id, j.branch_id, 'branch.settings')
    when 'receipt' then app.can_at(j.tenant_id, j.branch_id, 'branch.settings')
                     or (app.can_at(j.tenant_id, j.branch_id, 'bill.settle')
                         and exists (select 1 from public.bills b
                                      where b.id = j.bill_id
                                        and (b.status = 'open' or coalesce(b.closed_at, b.opened_at)
                                             >= (app.my_history_since() ->> j.branch_id::text)::timestamptz)))
    else app.can_at(j.tenant_id, j.branch_id, 'branch.settings') end
$$;

-- Slips of the last 12 hours that failed, have waited 30 s, or came out of a backup printer in the last
-- 10 minutes. Kitchen tickets drop out once every dish of the order is ready.
create or replace function public.print_alerts(p_branch uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with may as (
    select m.*, m.kitchen or m.receipt as any_kind
      from (select p_branch in (select app.my_branch_ids('kitchen.update')) or p_branch in (select app.my_branch_ids('order.write'))
                     or p_branch in (select app.my_branch_ids('branch.settings')) as kitchen,
                   p_branch in (select app.my_branch_ids('bill.settle')) or p_branch in (select app.my_branch_ids('branch.settings')) as receipt,
                   (app.my_history_since() ->> p_branch::text)::timestamptz as since) m
  ), found as (
    select j.*, case when j.status = 'failed' then 'failed'
                     when j.status <> 'done' and j.queued_at < now() - interval '30 seconds' then 'stuck'
                     else 'moved' end as state
      from public.print_jobs j, may
     where j.branch_id = p_branch and j.acknowledged_at is null
       and ((j.status = 'failed' and j.created_at > now() - interval '12 hours')
            or (j.status in ('queued', 'printing') and j.created_at > now() - interval '12 hours'
                and j.queued_at < now() - interval '30 seconds')
            -- Equal times: nobody has printed it again by hand since it moved.
            or (j.auto_moved_at > now() - interval '10 minutes' and j.queued_at = j.auto_moved_at))
       and case j.kind
             when 'kitchen' then may.kitchen and exists (
               select 1 from public.order_items i
                where i.order_id = j.order_id and i.status not in ('ready', 'served', 'voided'))
             when 'receipt' then may.receipt and exists (
               select 1 from public.bills b
                where b.id = j.bill_id and (b.status = 'open' or coalesce(b.closed_at, b.opened_at) >= may.since))
             else false end
  ), mine as (
    select * from found order by kind = 'receipt', created_at limit 50
  )
  select jsonb_build_object(
    'bridgeOnline', not may.any_kind or exists (select 1 from public.print_bridges b
        where b.branch_id = p_branch and b.revoked_at is null and b.last_seen_at > now() - interval '30 seconds'),
    -- Names only, for "print on another printer".
    'printers', case when may.any_kind then coalesce((
        select jsonb_agg(jsonb_build_object('key', p.key, 'name', p.printer ->> 'name',
                                            'width', coalesce((p.printer ->> 'width')::int, 80)) order by p.key = 'receipt', p.printer ->> 'name')
          from (select k.key, app.branch_printer(p_branch, k.key) as printer
                  from (select s.id::text as key from public.kitchen_stations s where s.branch_id = p_branch
                        union all select 'receipt') k) p
         where p.printer is not null), '[]') else '[]' end,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'state', m.state,
        'printer', coalesce(m.moved_from, m.target) ->> 'name',
        'printerKey', coalesce(m.target ->> 'key', case when m.kind = 'receipt' then 'receipt' end),
        'movedTo', case when m.moved_from is not null then m.target ->> 'name' end,
        'width', coalesce((m.target ->> 'width')::int, 80),
        'where', case when m.kind = 'kitchen'
                      then (m.payload ->> 'where') || case when m.payload ->> 'where' like 'โต๊ะ %' then '' else ' #' || (m.payload ->> 'orderRef') end
                      else (select case when s.label like '%#%' then s.label else 'โต๊ะ ' || s.label end
                              from public.bills b join public.table_sessions s on s.id = b.session_id where b.id = m.bill_id) end,
        'createdAt', m.created_at) order by m.kind = 'receipt', m.created_at) from mine m), '[]'))
    from may
$$;

-- The job, locked, if the caller may deal with it.
create or replace function app.lock_print_job(p_job uuid) returns public.print_jobs
language plpgsql security definer set search_path = '' as $$
declare
  j public.print_jobs;
begin
  select * into j from public.print_jobs where id = p_job for update;
  if not found or not app.can_handle_print(j) then
    raise exception 'ไม่พบงานพิมพ์' using errcode = 'PT404';
  end if;
  return j;
end $$;

-- Back in the queue on `p_target`.
create or replace function app.requeue_print_job(j public.print_jobs, p_target jsonb, p_again boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_home jsonb := coalesce(j.moved_from, j.target);
begin
  if j.status = 'done' and not (p_again and app.can_at(j.tenant_id, j.branch_id, 'branch.settings')) then
    raise exception 'ใบนี้พิมพ์ออกแล้ว' using errcode = 'PT409';
  end if;
  if j.status = 'printing' and j.claimed_at > now() - interval '30 seconds' then
    raise exception 'กำลังพิมพ์ใบนี้อยู่ รอสักครู่' using errcode = 'PT409';
  end if;
  update public.print_jobs
     set status = 'queued', target = p_target,
         moved_from = case when not app.same_printer(p_target, v_home) then v_home end,
         queued_at = now(), attempts = 0, claimed_at = null, claimed_by = null, error = null, printed_at = null,
         acknowledged_at = null, acknowledged_by = null,
         -- Tries reported as failed left no slip; a finished or unanswered one may have.
         may_repeat = j.may_repeat or j.status in ('done', 'printing')
   where id = j.id;
end $$;

-- "พิมพ์ใหม่": on the printer it is on now, at that printer's current address. p_again prints a finished
-- job once more (managers).
create or replace function public.reprint_print_job(p_job uuid, p_again boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  j        public.print_jobs := app.lock_print_job(p_job);
  v_target jsonb := app.branch_printer(j.branch_id, app.print_job_key(j));
begin
  -- A second tap: it is waiting already.
  if j.status = 'queued' and j.claimed_at is null and j.queued_at > now() - interval '30 seconds' then return j.id; end if;
  -- Finished lines cannot be laid out again: if the printer was changed for a narrower one, use the old address.
  if v_target is null or not app.paper_fits(j.kind, j.target, v_target) then v_target := j.target; end if;
  perform app.requeue_print_job(j, v_target || jsonb_build_object('name', case when j.kind = 'z_report' then j.target ->> 'name'
                                                                               else v_target ->> 'name' end), p_again);
  return j.id;
end $$;

-- "พิมพ์ที่เครื่องอื่น": a station's id, or 'receipt'.
create or replace function public.reroute_print_job(p_job uuid, p_printer text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  j        public.print_jobs := app.lock_print_job(p_job);
  v_target jsonb := app.branch_printer(j.branch_id, p_printer);
begin
  if j.kind not in ('kitchen', 'receipt') then
    raise exception 'งานนี้พิมพ์ที่เครื่องอื่นไม่ได้' using errcode = 'P0001';
  end if;
  if v_target is null then raise exception 'ไม่พบเครื่องพิมพ์' using errcode = 'PT404'; end if;
  if not app.paper_fits(j.kind, j.target, v_target) then
    raise exception 'กระดาษของเครื่องนี้แคบกว่าใบเสร็จ' using errcode = 'P0001';
  end if;
  perform app.requeue_print_job(j, v_target, false);
  return j.id;
end $$;

-- "จัดการแล้ว": staff told the kitchen or gave the paper themselves. A slip not printed yet is dropped, so
-- it cannot come out later and be cooked twice. Returns how many were still open.
create or replace function public.acknowledge_print_jobs(p_jobs uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  j       public.print_jobs;
  v_id    uuid;
  v_count int := 0;
begin
  if coalesce(cardinality(p_jobs), 0) not between 1 and 50 then
    raise exception 'เลือกได้ครั้งละ 1-50 ใบ' using errcode = 'P0001';
  end if;
  for v_id in select distinct unnest(p_jobs) order by 1 loop
    j := app.lock_print_job(v_id);
    continue when j.acknowledged_at is not null; -- the first person to say so stays on record
    update public.print_jobs
       set acknowledged_at = now(), acknowledged_by = auth.uid(),
           status = case when j.status = 'done' then 'done' else 'failed' end::public.print_job_status
     where id = j.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Same as before, plus backups, and what happened to each job.
create or replace function public.branch_printing(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_branch_settings(p_branch);
  return jsonb_build_object(
    'stations', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name,
                                                              'output', s.output, 'printer', s.printer,
                                                              'backup', case when s.backup_receipt then 'receipt' else s.backup_station_id::text end)
                                           order by s.name, s.key)
                            from public.kitchen_stations s where s.branch_id = p_branch), '[]'),
    'receiptPrinter', (select receipt_printer from public.branches where id = p_branch),
    'receiptBackup', (select receipt_backup_station_id from public.branches where id = p_branch),
    'bridges', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'createdAt', b.created_at,
                                                             'lastSeenAt', b.last_seen_at) order by b.created_at)
                           from public.print_bridges b where b.branch_id = p_branch and b.revoked_at is null), '[]'),
    'jobs', coalesce((select jsonb_agg(j order by j ->> 'createdAt' desc) from (
                        select jsonb_build_object('id', id, 'kind', kind, 'printer', target ->> 'name', 'status', status,
                                                  'attempts', attempts, 'error', error, 'createdAt', created_at,
                                                  'printedAt', printed_at, 'movedFrom', moved_from ->> 'name',
                                                  'acknowledgedAt', acknowledged_at,
                                                  'acknowledgedBy', (select p.display_name from public.profiles p
                                                                      where p.user_id = acknowledged_by)) j
                          from public.print_jobs where branch_id = p_branch order by created_at desc limit 20) x), '[]'));
end $$;

revoke execute on function app.branch_printer, app.print_job_key, app.paper_fits, app.same_printer, app.backup_printer,
  app.print_payload, app.can_handle_print, app.lock_print_job, app.requeue_print_job from public, anon, authenticated;
revoke execute on function public.set_printer_backup, public.print_alerts, public.reprint_print_job,
  public.reroute_print_job, public.acknowledge_print_jobs from public, anon;
grant execute on function public.set_printer_backup, public.print_alerts, public.reprint_print_job,
  public.reroute_print_job, public.acknowledge_print_jobs to authenticated;
