-- Ratings after a meal: a private link per paid bill, printed on the receipt or shown as a QR code.
-- One answer per bill, within 7 days. No name or contact is asked for; comments are erased after a
-- year (purge_feedback). Off until a branch turns it on: it makes receipts longer.

create table public.bill_feedback (
  bill_id     uuid primary key,
  tenant_id   uuid not null,
  branch_id   uuid not null,
  token       uuid not null unique default gen_random_uuid(),
  -- Null until the customer answers.
  score       smallint check (score between 1 and 5),
  comment     text check (char_length(comment) <= 500),
  answered_at timestamptz,
  created_at  timestamptz not null default now(),
  foreign key (bill_id, tenant_id) references public.bills (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  check ((score is null) = (answered_at is null) and (score is not null or comment is null))
);
create index on public.bill_feedback (branch_id, tenant_id);
create index on public.bill_feedback (answered_at) where comment is not null;
-- Read and written through the functions below only: whoever reads a token could answer for the customer.
alter table public.bill_feedback enable row level security;
revoke all on public.bill_feedback from anon, authenticated;

create function app.feedback_on(p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select b.settings -> 'feedback' ->> 'enabled' = 'true' from public.branches b where b.id = p_branch), false)
$$;

-- The bill's code, made the first time it is needed. Null when the branch doesn't ask, or the bill can't be rated.
create function app.feedback_token(p_bill uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b       public.bills;
  v_token uuid;
begin
  select * into b from public.bills where id = p_bill;
  if b.status is distinct from 'paid' or b.closed_at < now() - interval '7 days' or not app.feedback_on(b.branch_id) then
    return null;
  end if;
  insert into public.bill_feedback (bill_id, tenant_id, branch_id) values (b.id, b.tenant_id, b.branch_id) on conflict (bill_id) do nothing;
  select token into v_token from public.bill_feedback where bill_id = b.id;
  return v_token;
end $$;

create function public.bill_feedback_link(p_bill uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.bills;
begin
  select * into b from public.bills where id = p_bill;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.settle') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  return app.feedback_token(p_bill);
end $$;

create function public.set_feedback(p_branch uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.branches := app.branch_for_settings(p_branch);
begin
  update public.branches set settings = settings || jsonb_build_object('feedback', jsonb_build_object('enabled', coalesce(p_enabled, false))) where id = b.id;
end $$;

-- `p_feedback`: put the bill's rating code under the text (receipts, not tax documents).
drop function public.print_document(uuid, text);
create function public.print_document(p_bill uuid, p_text text, p_feedback boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b      public.bills;
  v_target jsonb;
  v_token uuid;
  v_id   uuid;
begin
  select * into b from public.bills where id = p_bill;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.settle') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  select receipt_printer into v_target from public.branches where id = b.branch_id;
  if v_target is null or not app.has_print_bridge(b.branch_id) then
    raise exception 'สาขานี้ยังไม่ได้ตั้งเครื่องพิมพ์ใบเสร็จ' using errcode = 'P0001';
  end if;
  if length(coalesce(p_text, '')) not between 1 and 8000 then
    raise exception 'เอกสารยาวเกินไป' using errcode = 'P0001';
  end if;
  if p_feedback then v_token := app.feedback_token(b.id); end if;
  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, bill_id)
  values (b.tenant_id, b.branch_id, 'receipt', v_target || '{"name":"ใบเสร็จ"}',
          -- A bridge from before this ignores the path and prints the text alone.
          jsonb_strip_nulls(jsonb_build_object('text', p_text, 'feedbackPath', '/r/' || v_token)), b.id)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- The customer's page (service_role: customers have no account).
-- ---------------------------------------------------------------------------
create function public.feedback_page(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'shop', jsonb_build_object('name', t.name, 'theme', t.theme, 'logoPath', t.logo_path, 'coverPath', t.cover_path),
           'branch', jsonb_build_object('name', br.name, 'theme', br.theme),
           'at', b.closed_at,
           'state', case when f.score is not null then 'done'
                         when b.status <> 'paid' or b.closed_at < now() - interval '7 days' or not app.feedback_on(br.id) then 'closed'
                         else 'open' end)
    into v
    from public.bill_feedback f
    join public.bills b on b.id = f.bill_id
    join public.branches br on br.id = f.branch_id
    join public.tenants t on t.id = f.tenant_id
   where f.token = p_token;
  if v is null then
    raise exception 'ไม่พบหน้านี้' using errcode = 'PT404';
  end if;
  return v;
end $$;

create function public.leave_feedback(p_token uuid, p_score int, p_comment text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f         public.bill_feedback;
  v_comment text := nullif(left(trim(coalesce(p_comment, '')), 500), '');
begin
  select * into f from public.bill_feedback where token = p_token for update;
  if not found then
    raise exception 'ไม่พบหน้านี้' using errcode = 'PT404';
  end if;
  if f.score is not null then
    -- The same answer sent twice (a retry after a timeout) is fine; a different one is not.
    if f.score = p_score and f.comment is not distinct from v_comment then return; end if;
    raise exception 'บิลนี้ให้คะแนนไปแล้ว' using errcode = 'PT409';
  end if;
  if (public.feedback_page(p_token) ->> 'state') <> 'open' then
    raise exception 'ให้คะแนนบิลนี้ไม่ได้แล้ว' using errcode = 'PT409';
  end if;
  update public.bill_feedback set score = p_score, comment = v_comment, answered_at = now() where bill_id = f.bill_id;
end $$;

-- ---------------------------------------------------------------------------
-- What the shop sees: by the day of the meal.
-- ---------------------------------------------------------------------------
create function public.branch_feedback(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  select * into r from app.report_days(p_branch, p_from, p_to, 92);
  return (
    with paid as (
      select b.id, b.session_id, (b.closed_at at time zone r.tz)::date as day, f.score, f.comment, f.answered_at
        from public.bills b left join public.bill_feedback f on f.bill_id = b.id
       where b.branch_id = p_branch and b.status = 'paid' and b.closed_at >= r.since and b.closed_at < r.until
    )
    select jsonb_build_object(
      'enabled', app.feedback_on(p_branch),
      'bills', (select count(*) from paid),
      'scores', (select jsonb_agg((select count(*) from paid where score = n) order by n) from generate_series(1, 5) n),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n, 'average', d.average, 'low', d.low) order by d.day)
                          from (select day, count(score) as n, round(avg(score), 2) as average, count(*) filter (where score <= 2) as low
                                  from paid where score is not null group by day) d), '[]'),
      -- Newest first; a number without words is already in the scores, except a low one worth asking about.
      'answers', coalesce((select jsonb_agg(jsonb_build_object('billId', a.id, 'score', a.score, 'comment', a.comment, 'at', a.answered_at, 'place', a.label) order by a.answered_at desc)
                             from (select p.*, s.label from paid p left join public.table_sessions s on s.id = p.session_id
                                    where p.comment is not null or p.score <= 2 order by p.answered_at desc limit 200) a), '[]')));
end $$;

create function public.purge_feedback() returns int
language sql security definer set search_path = '' as $$
  with gone as (update public.bill_feedback set comment = null where comment is not null and answered_at < now() - interval '1 year' returning 1)
  select count(*)::int from gone
$$;

revoke execute on function app.feedback_on(uuid), app.feedback_token(uuid), public.bill_feedback_link(uuid), public.set_feedback(uuid, boolean),
  public.print_document(uuid, text, boolean), public.feedback_page(uuid), public.leave_feedback(uuid, int, text),
  public.branch_feedback(uuid, date, date), public.purge_feedback() from public, anon, authenticated;
grant execute on function public.bill_feedback_link(uuid), public.set_feedback(uuid, boolean), public.print_document(uuid, text, boolean),
  public.branch_feedback(uuid, date, date) to authenticated;
grant execute on function public.feedback_page(uuid), public.leave_feedback(uuid, int, text), public.purge_feedback() to service_role;
