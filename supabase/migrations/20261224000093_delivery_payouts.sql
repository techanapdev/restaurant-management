-- What delivery apps say they paid: report files a shop downloads from its app, read on the shop's own device.
-- Only order numbers, days and amounts arrive here; customer names and phones in the file never leave the device.

create table public.delivery_statements (
  id         uuid primary key,
  tenant_id  uuid not null,
  branch_id  uuid not null,
  app        text not null check (app in ('lineman', 'grab', 'shopee', 'robinhood', 'other')),
  file_name  text not null check (char_length(file_name) between 1 and 200),
  file_hash  text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  -- Which heading held which field, to offer again with the next file of this app.
  columns    jsonb not null check (jsonb_typeof(columns) = 'object'),
  from_day   date not null,
  to_day     date not null,
  orders     int not null,
  net        numeric(12, 2) not null, -- what the file says was paid out
  received   numeric(12, 2) check (received between 0 and 100000000), -- what reached the bank, as the shop saw it
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_day <= to_day),
  unique (id, tenant_id),
  unique (branch_id, app, file_hash),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index delivery_statements_recent on public.delivery_statements (branch_id, created_at desc);
create index delivery_statements_created_by on public.delivery_statements (created_by) where created_by is not null;

create table public.delivery_statement_lines (
  statement_id uuid not null,
  line         int not null,
  tenant_id    uuid not null,
  branch_id    uuid not null,
  kind         text not null check (kind in ('order', 'cancelled', 'other')),
  ref          text check (char_length(ref) between 1 and 40),
  day          date not null,
  gross        numeric(12, 2) not null,
  fee          numeric(12, 2) not null, -- commission with its VAT
  net          numeric(12, 2) not null,
  label        text check (char_length(label) between 1 and 60),
  primary key (statement_id, line),
  check (kind = 'other' or ref is not null),
  foreign key (statement_id, tenant_id) references public.delivery_statements (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index delivery_statement_lines_day on public.delivery_statement_lines (branch_id, day);

alter table public.delivery_statements      enable row level security;
alter table public.delivery_statement_lines enable row level security;
revoke all on public.delivery_statements, public.delivery_statement_lines from public, anon, authenticated;
grant select on public.delivery_statements, public.delivery_statement_lines to authenticated;
create policy "read statements" on public.delivery_statements for select to authenticated using (branch_id in (select app.my_branch_ids('report.read')));
create policy "read statement lines" on public.delivery_statement_lines for select to authenticated using (branch_id in (select app.my_branch_ids('report.read')));
create trigger audit after insert or update or delete on public.delivery_statements for each row execute function app.audit();

/** The branch's shop, for people who close the day there. */
create function app.assert_payouts(p_branch uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(v_tenant, p_branch, 'dayclose.perform') then
    raise exception 'ไม่มีสิทธิ์จัดการรายงานของแอป' using errcode = 'PT403';
  end if;
  perform app.assert_feature(v_tenant, 'delivery_apps', 'แอปเดลิเวอรี');
  return v_tenant;
end $$;

/** Keep the lines read from one report file. The id comes from the device: sent twice, it is kept once. */
create function public.import_delivery_statement(p_id uuid, p_branch uuid, p_app text, p_file_name text, p_file_hash text,
                                                 p_columns jsonb, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_payouts(p_branch);
  v_old    public.delivery_statements;
begin
  select * into v_old from public.delivery_statements where branch_id = p_branch and app = p_app and file_hash = p_file_hash;
  if found then
    if v_old.id = p_id then
      return p_id;
    end if;
    raise exception 'นำเข้าไฟล์นี้ไปแล้ว ถ้าต้องการนำเข้าใหม่ให้ลบไฟล์เดิมก่อน' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 5000 then
    raise exception 'ไฟล์ต้องมี 1 ถึง 5,000 รายการ' using errcode = 'P0001';
  end if;
  if pg_column_size(p_columns) > 4000 then
    raise exception 'ชื่อคอลัมน์ยาวเกินไป' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) x (date date, gross numeric, fee numeric, net numeric)
              where x.date is null or x.date not between date '2015-01-01' and current_date + 1
                 or greatest(abs(x.gross), abs(x.fee), abs(x.net)) > 1000000) then
    raise exception 'มีวันที่หรือจำนวนเงินที่เป็นไปไม่ได้ในไฟล์ ตรวจคอลัมน์ที่เลือก' using errcode = 'P0001';
  end if;
  insert into public.delivery_statements (id, tenant_id, branch_id, app, file_name, file_hash, columns, from_day, to_day, orders, net, created_by)
  select p_id, v_tenant, p_branch, p_app, left(trim(p_file_name), 200), p_file_hash, p_columns,
         min(x.date), max(x.date), count(*) filter (where x.kind = 'order'), sum(x.net), auth.uid()
    from jsonb_to_recordset(p_lines) x (kind text, date date, net numeric);
  insert into public.delivery_statement_lines (statement_id, line, tenant_id, branch_id, kind, ref, day, gross, fee, net, label)
  select p_id, l.n, v_tenant, p_branch, l.v ->> 'kind', nullif(trim(l.v ->> 'ref'), ''), (l.v ->> 'date')::date,
         (l.v ->> 'gross')::numeric, (l.v ->> 'fee')::numeric, (l.v ->> 'net')::numeric, nullif(trim(l.v ->> 'label'), '')
    from jsonb_array_elements(p_lines) with ordinality l (v, n);
  return p_id;
end $$;

/** What reached the bank for one file (null: not checked yet). */
create function public.set_statement_received(p_statement uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  select branch_id into v_branch from public.delivery_statements where id = p_statement for update;
  perform app.assert_payouts(v_branch);
  if p_amount not between 0 and 100000000 then
    raise exception 'จำนวนเงินไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.delivery_statements set received = p_amount where id = p_statement;
end $$;

create function public.delete_delivery_statement(p_statement uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  select branch_id into v_branch from public.delivery_statements where id = p_statement for update;
  perform app.assert_payouts(v_branch);
  delete from public.delivery_statements where id = p_statement;
end $$;

/**
 * Report lines and keyed orders over some days, and a day either side so that orders near midnight pair up.
 * Files may overlap: an order counts once, as the newest file has it; equal ads in one file stay two.
 */
create function public.delivery_check(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if b.id is null or not app.can_at(b.tenant_id, b.id, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 92 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 3 เดือน' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('app', x.app, 'kind', x.kind, 'ref', x.ref, 'date', x.day, 'gross', x.gross, 'fee', x.fee, 'net', x.net, 'label', x.label)
                       order by x.day, x.ref, x.line)
        from (select distinct on (n.app, n.day, n.same, n.nth) n.* from (
                select s.app, s.created_at, l.*, i.same, row_number() over (partition by l.statement_id, l.day, i.same order by l.line) as nth
                  from public.delivery_statement_lines l
                  join public.delivery_statements s on s.id = l.statement_id
                 cross join lateral (select case when l.kind = 'other' then concat_ws('|', 'other', l.ref, l.label, l.net) else 'ref|' || l.ref end as same) i
                 where l.branch_id = b.id and l.day between p_from - 1 and p_to + 1) n
               order by n.app, n.day, n.same, n.nth, n.created_at desc, n.statement_id) x), '[]'),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.session_id, 'app', o.delivery_app, 'ref', o.delivery_ref, 'date', (o.created_at at time zone b.timezone)::date, 'total', t.total)
                       order by o.created_at)
        from (select distinct on (session_id) session_id, delivery_app, delivery_ref, created_at from public.orders
               where branch_id = b.id and delivery_app is not null
                 and created_at >= ((p_from - 1)::timestamp at time zone b.timezone) and created_at < ((p_to + 2)::timestamp at time zone b.timezone)
               order by session_id, created_at, id) o
       cross join lateral (select sum(bl.total) as total from public.bills bl where bl.session_id = o.session_id and bl.status = 'paid') t
       where t.total is not null), '[]'));
end $$;

revoke all on function app.assert_payouts(uuid), public.import_delivery_statement(uuid, uuid, text, text, text, jsonb, jsonb),
  public.set_statement_received(uuid, numeric), public.delete_delivery_statement(uuid), public.delivery_check(uuid, date, date) from public, anon;
revoke all on function app.assert_payouts(uuid) from authenticated;
grant execute on function public.import_delivery_statement(uuid, uuid, text, text, text, jsonb, jsonb),
  public.set_statement_received(uuid, numeric), public.delete_delivery_statement(uuid), public.delivery_check(uuid, date, date) to authenticated;
