-- Two unrelated pieces that shipped together:
--
-- A. Rate limits shared by every server instance.
--    A fixed-window counter keyed by (bucket, hashed key), e.g. ('login_ip', <ip>).
--    The web server calls public.rate_limit_hit() with the service-role key before
--    sign-in, PIN sign-in, QR and print-bridge requests. Only service_role may call
--    it: a browser calling it directly could fill other people's counters (lock an
--    email out of sign-in). Keys are stored as sha256 hashes, never raw IPs/emails,
--    and windows older than the previous one are deleted on every call, so the
--    table holds about two minutes of traffic.
--
-- B. Staff moves and dated loans between branches.
--    staff_transfer_requests (from the first migration) gets a kind (move or loan),
--    loan dates and a decision note. The flow, all through functions here:
--      * the source branch asks (staff.transfer.request there, and outranks the
--        person's role): move the person, or lend them for some days;
--      * the receiving branch's manager approves or rejects: staff.manage there
--        for a move, staff.loan for a loan (or someone with
--        staff.transfer.approve over both branches, as before);
--      * the person who asked may cancel while it is pending.
--    Approving a move ends the person's role at the source branch and starts it at
--    the receiving branch now (PIN staff's PIN moves with them). Approving a loan
--    adds a 'loan' role assignment from the first to the last day, in the
--    receiving branch's time zone. role_assignments already have starts_at/ends_at
--    and app.active_scopes() (behind every app.my_*_ids()) already honours them, so
--    a future loan grants nothing until its first day and nothing after its last.
--    Clients can no longer insert requests directly.
-- Every change is logged by the existing audit triggers.

-- =============================================================================
-- A. Rate limits
-- =============================================================================
create table app.rate_limit_hits (
  bucket       text        not null,
  key_hash     text        not null,
  window_start timestamptz not null,
  hits         int         not null default 1,
  primary key (bucket, key_hash, window_start)
);
create index on app.rate_limit_hits (window_start);
revoke all on app.rate_limit_hits from public, anon, authenticated;

-- Count one request; returns 0 when allowed, else the seconds until the window
-- resets (for Retry-After).
create or replace function public.rate_limit_hit(
  p_bucket text, p_key text, p_limit int, p_window_seconds int default 60
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_hits  int;
begin
  if p_bucket is null or p_bucket !~ '^[a-z_]{1,40}$'
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 3600 then
    raise exception 'bad rate limit arguments' using errcode = '22023';
  end if;

  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  -- Keep the table small: nothing older than the previous window is needed.
  delete from app.rate_limit_hits
   where bucket = p_bucket and window_start < v_start - make_interval(secs => p_window_seconds);

  insert into app.rate_limit_hits as h (bucket, key_hash, window_start)
  values (p_bucket, encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'), v_start)
  on conflict (bucket, key_hash, window_start) do update set hits = h.hits + 1
  returning hits into v_hits;

  if v_hits <= p_limit then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from v_start + make_interval(secs => p_window_seconds) - now())))::int;
end $$;

revoke execute on function public.rate_limit_hit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, int, int) to service_role;

-- =============================================================================
-- B. Staff moves and loans
-- =============================================================================
alter table public.staff_transfer_requests
  add column kind          public.assignment_kind not null default 'permanent',
  add column starts_on     date,
  add column ends_on       date,
  add column decision_note text,
  add constraint staff_transfer_requests_dates check (
    (kind = 'permanent' and starts_on is null and ends_on is null)
    or (kind = 'loan' and starts_on is not null and ends_on is not null
        and ends_on >= starts_on and ends_on - starts_on < 60)
  ),
  add constraint staff_transfer_requests_note_len check (length(note) <= 500 and length(decision_note) <= 500);

-- One open request per person at a time.
create unique index staff_transfer_requests_one_pending
  on public.staff_transfer_requests (tenant_id, user_id) where status = 'pending';

-- Requests go through public.request_staff_transfer() only.
drop policy "request transfer" on public.staff_transfer_requests;
revoke insert on public.staff_transfer_requests from authenticated;

-- Display name for a user (profile name, else the part of the email before @).
create or replace function app.user_label(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1), 'ไม่ระบุชื่อ')
    from auth.users u left join public.profiles p on p.user_id = u.id
   where u.id = p_user
$$;
revoke execute on function app.user_label(uuid) from public, anon;

-- The caller may decide this request (receiving branch's manager).
create or replace function app.can_decide_transfer(req public.staff_transfer_requests) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can_at(req.tenant_id, req.to_branch_id,
                    case when req.kind = 'loan' then 'staff.loan' else 'staff.manage' end)
      or (app.can_at(req.tenant_id, req.from_branch_id, 'staff.transfer.approve')
          and app.can_at(req.tenant_id, req.to_branch_id, 'staff.transfer.approve'))
$$;
revoke execute on function app.can_decide_transfer(public.staff_transfer_requests) from public, anon;

-- -----------------------------------------------------------------------------
-- Ask
-- -----------------------------------------------------------------------------
create or replace function public.request_staff_transfer(
  p_user uuid, p_from_branch uuid, p_to_branch uuid, p_kind public.assignment_kind,
  p_starts_on date default null, p_ends_on date default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_today  date;
  v_role   text;
  v_rank   int;
  v_id     uuid;
begin
  select b.tenant_id, (now() at time zone b.timezone)::date into v_tenant, v_today
    from public.branches b where b.id = p_from_branch and b.active;
  if v_tenant is null or not app.can_at(v_tenant, p_from_branch, 'staff.transfer.request') then
    raise exception 'คุณไม่ได้ดูแลพนักงานของสาขานี้' using errcode = 'PT403';
  end if;
  if not exists (select 1 from public.branches b where b.id = p_to_branch and b.tenant_id = v_tenant and b.active) then
    raise exception 'ไม่พบสาขาปลายทาง' using errcode = 'PT404';
  end if;
  if p_to_branch = p_from_branch then
    raise exception 'เลือกสาขาปลายทางที่ไม่ใช่สาขาเดิม';
  end if;
  if p_user = auth.uid() then
    raise exception 'ขอย้ายตัวเองไม่ได้' using errcode = 'PT403';
  end if;

  -- The person's own (not borrowed) role at the source branch, highest first.
  select ra.role_key, r.rank into v_role, v_rank
    from public.role_assignments ra join public.roles r on r.key = ra.role_key
   where ra.tenant_id = v_tenant and ra.user_id = p_user and ra.branch_id = p_from_branch
     and ra.kind = 'permanent' and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
   order by r.rank desc limit 1;
  if v_role is null then
    raise exception 'พนักงานคนนี้ไม่ได้ประจำสาขาต้นทาง';
  end if;
  if app.my_rank_at(v_tenant, p_from_branch) <= v_rank then
    raise exception 'ย้ายได้เฉพาะพนักงานที่ตำแหน่งต่ำกว่าคุณ' using errcode = 'PT403';
  end if;

  if p_kind = 'loan' then
    if app.is_pin_account(p_user) then
      raise exception 'พนักงานที่เข้าด้วย PIN ใช้ได้เฉพาะเครื่องของสาขาตัวเอง จึงยืมตัวไม่ได้';
    end if;
    if p_starts_on is null or p_ends_on is null then
      raise exception 'ระบุวันเริ่มและวันสุดท้ายของการยืมตัว';
    end if;
    if p_starts_on < v_today then
      raise exception 'วันเริ่มต้องเป็นวันนี้หรือหลังจากนี้';
    end if;
    if p_ends_on < p_starts_on then
      raise exception 'วันสุดท้ายต้องไม่ก่อนวันเริ่ม';
    end if;
    if p_ends_on - p_starts_on >= 60 then
      raise exception 'ยืมตัวได้ครั้งละไม่เกิน 60 วัน';
    end if;
    if p_starts_on > v_today + 90 then
      raise exception 'ขอล่วงหน้าได้ไม่เกิน 90 วัน';
    end if;
  end if;

  if exists (select 1 from public.staff_transfer_requests
              where tenant_id = v_tenant and user_id = p_user and status = 'pending') then
    raise exception 'พนักงานคนนี้มีคำขอที่รออนุมัติอยู่แล้ว' using errcode = 'PT409';
  end if;

  insert into public.staff_transfer_requests
    (tenant_id, user_id, role_key, from_branch_id, to_branch_id, kind, starts_on, ends_on, note, requested_by)
  values
    (v_tenant, p_user, v_role, p_from_branch, p_to_branch, p_kind,
     case when p_kind = 'loan' then p_starts_on end, case when p_kind = 'loan' then p_ends_on end,
     nullif(left(btrim(coalesce(p_note, '')), 500), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Approve / reject (receiving branch)
-- -----------------------------------------------------------------------------
create or replace function public.decide_staff_transfer(
  p_request uuid, p_approve boolean, p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req     public.staff_transfer_requests;
  v_tz    text;
  v_start timestamptz;
  v_end   timestamptz;
begin
  select * into req from public.staff_transfer_requests where id = p_request for update;
  if not found or not app.can_decide_transfer(req) then
    raise exception 'ไม่พบคำขอนี้ หรือคุณไม่ได้ดูแลสาขาที่รับพนักงาน' using errcode = 'PT404';
  end if;
  if req.status <> 'pending' then
    raise exception 'คำขอนี้ได้รับการตัดสินไปแล้ว' using errcode = 'PT409';
  end if;

  if p_approve then
    if app.my_rank_at(req.tenant_id, req.to_branch_id)
       <= (select r.rank from public.roles r where r.key = req.role_key) then
      raise exception 'อนุมัติได้เฉพาะพนักงานที่ตำแหน่งต่ำกว่าคุณ' using errcode = 'PT403';
    end if;
    if not exists (
      select 1 from public.role_assignments ra
       where ra.tenant_id = req.tenant_id and ra.user_id = req.user_id and ra.branch_id = req.from_branch_id
         and ra.kind = 'permanent' and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
    ) then
      raise exception 'พนักงานคนนี้ไม่ได้อยู่สาขาต้นทางแล้ว';
    end if;

    if req.kind = 'loan' then
      select b.timezone into v_tz from public.branches b where b.id = req.to_branch_id;
      v_start := greatest(now(), req.starts_on::timestamp at time zone v_tz);
      v_end := (req.ends_on + 1)::timestamp at time zone v_tz;
      if v_end <= now() then
        raise exception 'เลยช่วงวันที่ยืมตัวแล้ว';
      end if;
      insert into public.role_assignments
        (tenant_id, user_id, role_key, branch_id, kind, starts_at, ends_at, transfer_request_id, created_by)
      values
        (req.tenant_id, req.user_id, req.role_key, req.to_branch_id, 'loan', v_start, v_end, req.id, auth.uid());
    else
      update public.role_assignments
         set ends_at = now(), ended_reason = 'transfer', transfer_request_id = req.id
       where tenant_id = req.tenant_id and user_id = req.user_id and branch_id = req.from_branch_id
         and kind = 'permanent' and (ends_at is null or ends_at > now());
      insert into public.role_assignments (tenant_id, user_id, role_key, branch_id, transfer_request_id, created_by)
      values (req.tenant_id, req.user_id, req.role_key, req.to_branch_id, req.id, auth.uid());
      -- A PIN works on the devices of the person's branch: it moves with them.
      update public.staff_pins set branch_id = req.to_branch_id, updated_at = now()
       where user_id = req.user_id and branch_id = req.from_branch_id;
    end if;
  end if;

  update public.staff_transfer_requests
     set status = case when p_approve then 'approved' else 'rejected' end::public.transfer_status,
         decided_by = auth.uid(), decided_at = now(),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
   where id = req.id;
end $$;

-- The original approve function now follows the same rules (and handles loans).
create or replace function public.decide_transfer(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.decide_staff_transfer(p_request, p_approve, null);
end $$;

-- -----------------------------------------------------------------------------
-- Cancel (whoever asked, while pending)
-- -----------------------------------------------------------------------------
create or replace function public.cancel_staff_transfer(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.staff_transfer_requests;
begin
  select * into req from public.staff_transfer_requests where id = p_request for update;
  if not found or req.requested_by is distinct from auth.uid() then
    raise exception 'ยกเลิกได้เฉพาะคำขอที่คุณส่งเอง' using errcode = 'PT404';
  end if;
  if req.status <> 'pending' then
    raise exception 'คำขอนี้ได้รับการตัดสินไปแล้ว' using errcode = 'PT409';
  end if;
  update public.staff_transfer_requests
     set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
   where id = req.id;
end $$;

-- -----------------------------------------------------------------------------
-- Read: requests the caller may see, with names (the receiving manager may not
-- otherwise see a profile from another branch). Pending first, then the latest 200.
-- -----------------------------------------------------------------------------
create or replace function public.staff_transfer_list(p_tenant uuid)
returns table (
  id uuid, kind public.assignment_kind, status public.transfer_status,
  user_id uuid, user_name text, role_key text, role_name text,
  from_branch_id uuid, from_branch_name text, to_branch_id uuid, to_branch_name text,
  starts_on date, ends_on date, note text, decision_note text,
  requested_by_name text, requested_at timestamptz, decided_by_name text, decided_at timestamptz,
  can_decide boolean, can_cancel boolean
)
language sql stable security definer set search_path = '' as $$
  select q.id, q.kind, q.status, q.user_id, app.user_label(q.user_id), q.role_key, r.name,
         q.from_branch_id, bf.name, q.to_branch_id, bt.name,
         q.starts_on, q.ends_on, q.note, q.decision_note,
         app.user_label(q.requested_by), q.requested_at,
         case when q.decided_by is not null then app.user_label(q.decided_by) end, q.decided_at,
         q.status = 'pending' and app.can_decide_transfer(q),
         q.status = 'pending' and q.requested_by = (select auth.uid())
    from public.staff_transfer_requests q
    join public.roles r on r.key = q.role_key
    join public.branches bf on bf.id = q.from_branch_id
    join public.branches bt on bt.id = q.to_branch_id
   where q.tenant_id = p_tenant
     and (q.user_id = (select auth.uid())
          or q.requested_by = (select auth.uid())
          or q.from_branch_id in (select app.my_branch_ids('staff.read'))
          or q.to_branch_id in (select app.my_branch_ids('staff.read'))
          or app.can_decide_transfer(q))
   order by (q.status = 'pending') desc, coalesce(q.decided_at, q.requested_at) desc
   limit 300
$$;

-- What the request dialog offers: branches the caller can send staff from (with
-- the staff they outrank there) and every open branch of the shop as a target.
create or replace function public.staff_transfer_options(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'fromBranches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name,
               'staff', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'userId', s.user_id, 'name', app.user_label(s.user_id),
                          'roleKey', s.role_key, 'roleName', s.role_name,
                          'pinOnly', app.is_pin_account(s.user_id),
                          'pending', exists (select 1 from public.staff_transfer_requests p
                                              where p.tenant_id = p_tenant and p.user_id = s.user_id
                                                and p.status = 'pending'))
                        order by app.user_label(s.user_id))
                   from (select distinct on (ra.user_id) ra.user_id, ra.role_key, r.name as role_name, r.rank
                           from public.role_assignments ra join public.roles r on r.key = ra.role_key
                          where ra.tenant_id = p_tenant and ra.branch_id = b.id and ra.kind = 'permanent'
                            and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
                            and ra.user_id <> (select auth.uid())
                          order by ra.user_id, r.rank desc) s
                  where s.rank < app.my_rank_at(p_tenant, b.id)), '[]'))
             order by b.name)
        from public.branches b
       where b.tenant_id = p_tenant and b.active
         and app.can_at(p_tenant, b.id, 'staff.transfer.request')), '[]'),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b
       where b.tenant_id = p_tenant and b.active
         and p_tenant in (select app.my_tenant_ids('branch.read'))), '[]')
  )
$$;

revoke execute on function
  public.request_staff_transfer(uuid, uuid, uuid, public.assignment_kind, date, date, text),
  public.decide_staff_transfer(uuid, boolean, text),
  public.decide_transfer(uuid, boolean),
  public.cancel_staff_transfer(uuid),
  public.staff_transfer_list(uuid),
  public.staff_transfer_options(uuid)
from public, anon;
grant execute on function
  public.request_staff_transfer(uuid, uuid, uuid, public.assignment_kind, date, date, text),
  public.decide_staff_transfer(uuid, boolean, text),
  public.decide_transfer(uuid, boolean),
  public.cancel_staff_transfer(uuid),
  public.staff_transfer_list(uuid),
  public.staff_transfer_options(uuid)
to authenticated;
