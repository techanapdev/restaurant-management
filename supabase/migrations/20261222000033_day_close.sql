-- =============================================================================
-- Daily close and cash drawer (review 2026-12, P1).
--
--  * cash_drawer_sessions: one drawer at a time per branch, opened with a float
--    and closed with a count. Expected cash = float + confirmed cash payments
--    while the drawer was open + pay-ins − pay-outs (no refunds exist yet).
--    Mirrors packages/restaurant/src/day-close.ts (expectedCash); pgTAP checks it.
--  * cash_movements: pay-in / pay-out with a reason; the id comes from the
--    device so a retried request is a no-op.
--  * day_closes: one per branch and business date (the branch's time zone,
--    Asia/Bangkok by default). Totals come from confirmed payments, paid bills
--    and voided items inside that day; cash comes from the drawers it closes.
--  * Writes only through the SECURITY DEFINER functions below, which need
--    dayclose.perform at the branch. Managers and report.read holders read.
-- =============================================================================

create table public.day_closes (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  branch_id        uuid not null,
  business_date    date not null,
  period_start     timestamptz not null,
  period_end       timestamptz not null,
  -- Confirmed payments by method in baht: {"cash": 120.00, "promptpay": 0, ...}.
  totals_by_method jsonb not null,
  payments_total   numeric(12, 2) not null,
  bills_count      int not null,
  discounts_total  numeric(12, 2) not null,
  voids_count      int not null,
  voids_total      numeric(12, 2) not null,
  -- Null when no cash drawer was used that day.
  cash_expected    numeric(12, 2),
  cash_counted     numeric(12, 2),
  cash_difference  numeric(12, 2),
  note             text check (length(note) <= 500),
  closed_by        uuid not null references auth.users (id),
  closed_at        timestamptz not null default now(),
  unique (id, tenant_id),
  unique (branch_id, business_date),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.day_closes (tenant_id);
create index on public.day_closes (closed_by);

create table public.cash_drawer_sessions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  branch_id     uuid not null,
  opening_float numeric(12, 2) not null check (opening_float >= 0),
  opened_by     uuid not null references auth.users (id),
  opened_at     timestamptz not null default now(),
  closed_by     uuid references auth.users (id),
  closed_at     timestamptz,
  counted_cash  numeric(12, 2) check (counted_cash >= 0),
  expected_cash numeric(12, 2),
  difference    numeric(12, 2),
  -- What was counted, by note/coin: {"1000": 2, "500": 1, ..., "coins": 35.50}.
  denominations jsonb,
  note          text check (length(note) <= 500),
  day_close_id  uuid,
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id)    references public.branches (id, tenant_id) on delete cascade,
  foreign key (day_close_id, tenant_id) references public.day_closes (id, tenant_id),
  check ((closed_at is null) = (counted_cash is null))
);
create unique index cash_drawer_one_open on public.cash_drawer_sessions (branch_id) where closed_at is null;
create index on public.cash_drawer_sessions (branch_id, opened_at desc);
create index on public.cash_drawer_sessions (tenant_id);
create index on public.cash_drawer_sessions (day_close_id);
create index on public.cash_drawer_sessions (opened_by);
create index on public.cash_drawer_sessions (closed_by);

create table public.cash_movements (
  id         uuid primary key,
  tenant_id  uuid not null,
  branch_id  uuid not null,
  drawer_id  uuid not null,
  kind       text not null check (kind in ('pay_in', 'pay_out')),
  amount     numeric(12, 2) not null check (amount > 0),
  reason     text not null check (length(trim(reason)) between 1 and 200),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (drawer_id, tenant_id) references public.cash_drawer_sessions (id, tenant_id) on delete cascade
);
create index on public.cash_movements (drawer_id);
create index on public.cash_movements (branch_id);
create index on public.cash_movements (tenant_id);
create index on public.cash_movements (created_by);

alter table public.day_closes           enable row level security;
alter table public.cash_drawer_sessions enable row level security;
alter table public.cash_movements       enable row level security;

revoke insert, update, delete on public.day_closes, public.cash_drawer_sessions, public.cash_movements from authenticated, anon;
revoke all on public.day_closes, public.cash_drawer_sessions, public.cash_movements from anon;

create policy "managers read day closes" on public.day_closes for select to authenticated
  using (branch_id in (select app.my_branch_ids('dayclose.perform')) or branch_id in (select app.my_branch_ids('report.read')));
create policy "managers read cash drawers" on public.cash_drawer_sessions for select to authenticated
  using (branch_id in (select app.my_branch_ids('dayclose.perform')) or branch_id in (select app.my_branch_ids('report.read')));
create policy "managers read cash movements" on public.cash_movements for select to authenticated
  using (branch_id in (select app.my_branch_ids('dayclose.perform')) or branch_id in (select app.my_branch_ids('report.read')));

create trigger audit after insert or update or delete on public.day_closes
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.cash_drawer_sessions
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.cash_movements
  for each row execute function app.audit();

-- Z-reports print on the receipt printer through the bridge.
alter table public.print_jobs drop constraint print_jobs_kind_check;
alter table public.print_jobs add constraint print_jobs_kind_check
  check (kind in ('kitchen', 'receipt', 'test', 'z_report'));

-- -----------------------------------------------------------------------------
-- Internal helpers
-- -----------------------------------------------------------------------------

-- The branch's tenant when the caller holds dayclose.perform there.
create or replace function app.assert_dayclose(p_branch uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'dayclose.perform') then
    raise exception 'ไม่มีสิทธิ์ปิดรอบของสาขานี้' using errcode = 'PT403';
  end if;
  return v_tenant;
end $$;

-- The branch's tenant when the caller may see its closes (dayclose.perform or report.read).
create or replace function app.assert_dayclose_read(p_branch uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not (app.can_at(v_tenant, p_branch, 'dayclose.perform')
                              or app.can_at(v_tenant, p_branch, 'report.read')) then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  return v_tenant;
end $$;

-- Today in the branch's time zone.
create or replace function app.branch_today(p_branch uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone b.timezone)::date from public.branches b where b.id = p_branch
$$;

-- Cash parts of a drawer up to p_until (open drawers: now). Expected =
-- float + cash sales − cash refunds + pay-ins − pay-outs (refunds: none yet).
create or replace function app.drawer_cash(p_drawer uuid, p_until timestamptz default now())
returns table (opening_float numeric, cash_sales numeric, cash_refunds numeric, pay_ins numeric, pay_outs numeric, expected numeric)
language sql stable security definer set search_path = '' as $$
  with d as (select * from public.cash_drawer_sessions where id = p_drawer),
  parts as (
    select d.opening_float,
           (select coalesce(sum(p.amount), 0) from public.payments p
             where p.branch_id = d.branch_id and p.method = 'cash' and p.status = 'confirmed'
               and p.confirmed_at >= d.opened_at and p.confirmed_at <= coalesce(d.closed_at, p_until)) as cash_sales,
           0::numeric as cash_refunds,
           (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.drawer_id = d.id and m.kind = 'pay_in') as pay_ins,
           (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.drawer_id = d.id and m.kind = 'pay_out') as pay_outs
      from d
  )
  select opening_float, cash_sales, cash_refunds, pay_ins, pay_outs,
         opening_float + cash_sales - cash_refunds + pay_ins - pay_outs
    from parts
$$;

-- What a business day adds up to at a branch (baht).
create or replace function app.day_totals(p_branch uuid, p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (
    select id, (p_date::timestamp at time zone timezone) as since,
           ((p_date + 1)::timestamp at time zone timezone) as until
      from public.branches where id = p_branch
  ),
  pay as (
    select m.method::text as method, coalesce(sum(p.amount), 0) as amount
      from b cross join unnest(enum_range(null::public.payment_method)) as m(method)
      left join public.payments p on p.branch_id = b.id and p.method = m.method and p.status = 'confirmed'
                                 and p.confirmed_at >= b.since and p.confirmed_at < b.until
     group by m.method
  )
  select jsonb_build_object(
    'businessDate', p_date,
    'periodStart', b.since,
    'periodEnd', b.until,
    'byMethod', (select jsonb_object_agg(method, amount) from pay),
    'paymentsTotal', (select coalesce(sum(amount), 0) from pay),
    'billsCount', (select count(*) from public.bills x
                    where x.branch_id = b.id and x.status = 'paid' and x.closed_at >= b.since and x.closed_at < b.until),
    'discountsTotal', (select coalesce(sum(x.discount), 0) from public.bills x
                        where x.branch_id = b.id and x.status = 'paid' and x.closed_at >= b.since and x.closed_at < b.until),
    'voidsCount', (select count(*) from public.order_items i
                    where i.branch_id = b.id and i.status = 'voided' and i.status_at >= b.since and i.status_at < b.until),
    'voidsTotal', (select coalesce(sum(i.qty * i.unit_price), 0) from public.order_items i
                    where i.branch_id = b.id and i.status = 'voided' and i.status_at >= b.since and i.status_at < b.until))
    from b
$$;

-- Close a drawer (locked by the caller) with the counted cash.
create or replace function app.close_drawer(p_drawer uuid, p_counted numeric, p_denominations jsonb, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_expected numeric;
begin
  if p_counted is null or p_counted < 0 or p_counted <> round(p_counted, 2) then
    raise exception 'กรอกยอดเงินที่นับได้' using errcode = 'P0001';
  end if;
  select expected into v_expected from app.drawer_cash(p_drawer, now());
  update public.cash_drawer_sessions
     set closed_at = now(), closed_by = auth.uid(), counted_cash = p_counted,
         expected_cash = v_expected, difference = p_counted - v_expected,
         denominations = case when jsonb_typeof(p_denominations) = 'object' then p_denominations end,
         note = nullif(trim(left(p_note, 500)), '')
   where id = p_drawer;
end $$;

revoke execute on function app.assert_dayclose, app.assert_dayclose_read, app.branch_today, app.drawer_cash,
  app.day_totals, app.close_drawer from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Writes (dayclose.perform)
-- -----------------------------------------------------------------------------

create or replace function public.open_cash_drawer(p_branch uuid, p_float numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose(p_branch);
  v_id     uuid;
begin
  if p_float is null or p_float < 0 or p_float > 1000000 or p_float <> round(p_float, 2) then
    raise exception 'เงินทอนตั้งต้นไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  perform 1 from public.branches where id = p_branch for update;
  if exists (select 1 from public.cash_drawer_sessions where branch_id = p_branch and closed_at is null) then
    raise exception 'เปิดลิ้นชักไว้แล้ว' using errcode = 'P0001';
  end if;
  insert into public.cash_drawer_sessions (tenant_id, branch_id, opening_float, opened_by)
  values (v_tenant, p_branch, p_float, auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- Pay-in / pay-out on the open drawer. Resending the same id is a no-op.
create or replace function public.record_cash_movement(
  p_id uuid, p_branch uuid, p_kind text, p_amount numeric, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose(p_branch);
  v_drawer uuid;
  existing public.cash_movements;
begin
  select * into existing from public.cash_movements where id = p_id;
  if found then
    if existing.branch_id <> p_branch then
      raise exception 'movement id already used' using errcode = '23505';
    end if;
    return existing.id;
  end if;
  if p_kind not in ('pay_in', 'pay_out') then
    raise exception 'ประเภทรายการไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 or p_amount <> round(p_amount, 2) then
    raise exception 'จำนวนเงินไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) not between 1 and 200 then
    raise exception 'กรอกเหตุผล' using errcode = 'P0001';
  end if;
  select id into v_drawer from public.cash_drawer_sessions
   where branch_id = p_branch and closed_at is null for update;
  if v_drawer is null then
    raise exception 'ยังไม่ได้เปิดลิ้นชัก' using errcode = 'P0001';
  end if;
  insert into public.cash_movements (id, tenant_id, branch_id, drawer_id, kind, amount, reason, created_by)
  values (p_id, v_tenant, p_branch, v_drawer, p_kind, p_amount, trim(p_reason), auth.uid());
  return p_id;
end $$;

-- End a shift: count and close the open drawer without closing the day.
create or replace function public.close_cash_drawer(
  p_branch uuid, p_counted numeric, p_denominations jsonb default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose(p_branch);
  v_drawer uuid;
begin
  select id into v_drawer from public.cash_drawer_sessions
   where branch_id = p_branch and closed_at is null for update;
  if v_drawer is null then
    raise exception 'ยังไม่ได้เปิดลิ้นชัก' using errcode = 'P0001';
  end if;
  perform app.close_drawer(v_drawer, p_counted, p_denominations, p_note);
  return v_drawer;
end $$;

-- Close a business day: closes the open drawer (with the count), records the
-- day's totals and claims every closed drawer not yet in a day close.
create or replace function public.close_day(
  p_branch uuid, p_business_date date default null, p_counted numeric default null,
  p_denominations jsonb default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose(p_branch);
  v_date   date := coalesce(p_business_date, app.branch_today(p_branch));
  v_drawer uuid;
  t        jsonb;
  v_id     uuid;
begin
  perform 1 from public.branches where id = p_branch for update;  -- one close at a time
  if v_date > app.branch_today(p_branch) then
    raise exception 'ปิดรอบล่วงหน้าไม่ได้' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.day_closes where branch_id = p_branch and business_date = v_date) then
    raise exception 'ปิดรอบวันนี้ไปแล้ว' using errcode = 'P0001';
  end if;

  select id into v_drawer from public.cash_drawer_sessions
   where branch_id = p_branch and closed_at is null for update;
  if v_drawer is not null then
    if p_counted is null then
      raise exception 'นับเงินในลิ้นชักก่อนปิดรอบ' using errcode = 'P0001';
    end if;
    perform app.close_drawer(v_drawer, p_counted, p_denominations, p_note);
  end if;

  t := app.day_totals(p_branch, v_date);
  insert into public.day_closes (tenant_id, branch_id, business_date, period_start, period_end, totals_by_method,
                                 payments_total, bills_count, discounts_total, voids_count, voids_total, note, closed_by)
  values (v_tenant, p_branch, v_date, (t ->> 'periodStart')::timestamptz, (t ->> 'periodEnd')::timestamptz, t -> 'byMethod',
          (t ->> 'paymentsTotal')::numeric, (t ->> 'billsCount')::int, (t ->> 'discountsTotal')::numeric,
          (t ->> 'voidsCount')::int, (t ->> 'voidsTotal')::numeric, nullif(trim(left(p_note, 500)), ''), auth.uid())
  returning id into v_id;

  update public.cash_drawer_sessions set day_close_id = v_id
   where branch_id = p_branch and closed_at is not null and day_close_id is null
     and opened_at < (t ->> 'periodEnd')::timestamptz;

  update public.day_closes c
     set cash_expected = s.expected, cash_counted = s.counted, cash_difference = s.diff
    from (select sum(expected_cash) as expected, sum(counted_cash) as counted, sum(difference) as diff
            from public.cash_drawer_sessions where day_close_id = v_id having count(*) > 0) s
   where c.id = v_id;
  return v_id;
end $$;

-- Queue a Z-report (formatted by the device at the printer's width) on the receipt printer.
create or replace function public.print_z_report(p_day_close uuid, p_text text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c        public.day_closes;
  v_target jsonb;
  v_id     uuid;
begin
  select * into c from public.day_closes where id = p_day_close;
  if not found or not (app.can_at(c.tenant_id, c.branch_id, 'dayclose.perform')
                       or app.can_at(c.tenant_id, c.branch_id, 'report.read')) then
    raise exception 'ไม่พบรายการปิดรอบ' using errcode = 'PT404';
  end if;
  select receipt_printer into v_target from public.branches where id = c.branch_id;
  if v_target is null or not app.has_print_bridge(c.branch_id) then
    raise exception 'สาขานี้ยังไม่ได้ตั้งเครื่องพิมพ์ใบเสร็จ' using errcode = 'P0001';
  end if;
  if length(coalesce(p_text, '')) not between 1 and 8000 then
    raise exception 'เอกสารยาวเกินไป' using errcode = 'P0001';
  end if;
  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload)
  values (c.tenant_id, c.branch_id, 'z_report', v_target || '{"name":"ใบสรุปปิดรอบ"}',
          jsonb_build_object('text', p_text, 'dayCloseId', c.id))
  returning id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Read model (dayclose.perform or report.read)
-- -----------------------------------------------------------------------------

-- The open drawer with its live cash parts, today's running totals, and
-- whether today is already closed. Expected cash is computed by the app
-- (expectedCash) from these parts.
create or replace function public.day_close_status(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose_read(p_branch);
  v_today  date := app.branch_today(p_branch);
  d        public.cash_drawer_sessions;
  v_drawer jsonb;
begin
  select * into d from public.cash_drawer_sessions where branch_id = p_branch and closed_at is null;
  if found then
    select jsonb_build_object(
             'id', d.id, 'openedAt', d.opened_at,
             'openedBy', coalesce((select display_name from public.profiles where user_id = d.opened_by), ''),
             'openingFloat', c.opening_float, 'cashSales', c.cash_sales, 'cashRefunds', c.cash_refunds,
             'payIns', c.pay_ins, 'payOuts', c.pay_outs,
             'movements', coalesce((
               select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'reason', m.reason,
                                                   'createdAt', m.created_at,
                                                   'createdBy', coalesce(pr.display_name, ''))
                                order by m.created_at desc)
                 from public.cash_movements m left join public.profiles pr on pr.user_id = m.created_by
                where m.drawer_id = d.id), '[]'::jsonb))
      into v_drawer
      from app.drawer_cash(d.id, now()) c;
  end if;
  return jsonb_build_object(
    'today', v_today,
    'shopName', (select t.name from public.tenants t where t.id = v_tenant),
    'branchName', (select b.name from public.branches b where b.id = p_branch),
    -- Paper width when Z-reports can go to the receipt printer through a bridge, else null.
    'printerWidth', (select coalesce((b.receipt_printer ->> 'width')::int, 80) from public.branches b
                      where b.id = p_branch and b.receipt_printer is not null and app.has_print_bridge(p_branch)),
    'canClose', app.can_at(v_tenant, p_branch, 'dayclose.perform'),
    'todayClosed', exists (select 1 from public.day_closes where branch_id = p_branch and business_date = v_today),
    'drawer', v_drawer,
    'unclaimedDrawers', (select count(*) from public.cash_drawer_sessions
                          where branch_id = p_branch and closed_at is not null and day_close_id is null),
    'totals', app.day_totals(p_branch, v_today));
end $$;

-- Past closes, newest first, with their drawers and movements.
create or replace function public.day_close_history(p_branch uuid, p_limit int default 60) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose_read(p_branch);
begin
  return coalesce((
    select jsonb_agg(r order by (r ->> 'businessDate') desc)
      from (
        select jsonb_build_object(
                 'id', c.id, 'businessDate', c.business_date, 'byMethod', c.totals_by_method,
                 'paymentsTotal', c.payments_total, 'billsCount', c.bills_count,
                 'discountsTotal', c.discounts_total, 'voidsCount', c.voids_count, 'voidsTotal', c.voids_total,
                 'cashExpected', c.cash_expected, 'cashCounted', c.cash_counted, 'cashDifference', c.cash_difference,
                 'note', c.note, 'closedAt', c.closed_at,
                 'closedBy', coalesce((select display_name from public.profiles where user_id = c.closed_by), ''),
                 'drawers', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'id', d.id, 'openedAt', d.opened_at, 'closedAt', d.closed_at,
                            'openingFloat', d.opening_float, 'countedCash', d.counted_cash,
                            'expectedCash', d.expected_cash, 'difference', d.difference,
                            'denominations', d.denominations, 'note', d.note,
                            'movements', coalesce((
                              select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount,
                                                                  'reason', m.reason, 'createdAt', m.created_at)
                                               order by m.created_at)
                                from public.cash_movements m where m.drawer_id = d.id), '[]'::jsonb))
                          order by d.opened_at)
                     from public.cash_drawer_sessions d where d.day_close_id = c.id), '[]'::jsonb)) as r
          from public.day_closes c
         where c.branch_id = p_branch
         order by c.business_date desc
         limit least(greatest(coalesce(p_limit, 60), 1), 366)
      ) x), '[]'::jsonb);
end $$;

revoke execute on function public.open_cash_drawer, public.record_cash_movement, public.close_cash_drawer,
  public.close_day, public.print_z_report, public.day_close_status, public.day_close_history from public, anon;
grant execute on function public.open_cash_drawer, public.record_cash_movement, public.close_cash_drawer,
  public.close_day, public.print_z_report, public.day_close_status, public.day_close_history to authenticated;
