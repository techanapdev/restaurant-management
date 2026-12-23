-- Cashiers, waiters and the kitchen work with today's bills and orders. Older ones add up to the shop's
-- sales, so they are for people who may see reports (owner, managers); a customer coming back later for a
-- tax invoice is helped by the manager. "Today" is the branch's day, or the last 12 hours for shops open
-- past midnight. Open bills and tables are always visible.

-- {branch id: the oldest moment this person may look back to}. One lookup per query, not per row.
create or replace function app.my_history_since() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.id, case when b.id in (select app.my_branch_ids('report.read')) then '-infinity'
                                              else least(app.day_start(b.timezone), now() - interval '12 hours') end), '{}')
    from public.branches b where b.id in (select app.my_branch_ids('order.read'))
$$;
revoke execute on function app.my_history_since() from public, anon;
grant execute on function app.my_history_since() to authenticated;

-- These let anyone who settles bills read all of them; every write goes through functions already.
drop policy "settle bills" on public.bills;
drop policy "write bill lines" on public.bill_lines;

drop policy "read bills" on public.bills;
create policy "read bills" on public.bills for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read'))
         and (status = 'open' or coalesce(closed_at, opened_at) >= ((select app.my_history_since()) ->> branch_id::text)::timestamptz));

-- Payments and invoices follow their bill.
drop policy "read payments" on public.payments;
create policy "read payments" on public.payments for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')) and exists (select 1 from public.bills b where b.id = bill_id));
drop policy "read tax invoices" on public.tax_invoices;
create policy "read tax invoices" on public.tax_invoices for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')) and exists (select 1 from public.bills b where b.id = bill_id));

drop policy "read orders" on public.orders;
create policy "read orders" on public.orders for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read'))
         and (created_at >= ((select app.my_history_since()) ->> branch_id::text)::timestamptz
              or exists (select 1 from public.table_sessions s where s.id = session_id and s.status <> 'closed')));
drop policy "read order items" on public.order_items;
create policy "read order items" on public.order_items for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read'))
         and (created_at >= ((select app.my_history_since()) ->> branch_id::text)::timestamptz
              or exists (select 1 from public.orders o where o.id = order_id)));

-- Print jobs hold whole receipts and the end-of-day report. Screens read them through branch_printing().
drop policy "branch staff read print jobs" on public.print_jobs;
create policy "managers read print jobs" on public.print_jobs for select to authenticated
  using (branch_id in (select app.my_branch_ids('branch.settings')));

-- The day's bills, now for any day; other days than today need reports.
drop function public.branch_day_bills(uuid);
CREATE OR REPLACE FUNCTION public.branch_day_bills(p_branch uuid, p_date date default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  br     public.branches;
  v_from timestamptz;
begin
  select * into br from public.branches where id = p_branch;
  if not found or not app.can_at(br.tenant_id, br.id, 'bill.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  v_from := case when p_date is null then app.day_start(br.timezone) else p_date::timestamp at time zone br.timezone end;
  if v_from < app.day_start(br.timezone) and not app.can_at(br.tenant_id, br.id, 'report.read') then
    raise exception 'ดูบิลย้อนหลังได้เฉพาะผู้จัดการ' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'sessionId', x.session_id, 'label', s.label, 'status', x.status, 'total', x.total,
             'closedAt', x.closed_at,
             'methods', (select coalesce(jsonb_agg(distinct p.method), '[]'::jsonb) from public.payments p
                          where p.bill_id = x.id and p.status = 'confirmed'),
             'taxInvoice', exists (select 1 from public.tax_invoices ti where ti.bill_id = x.id),
             'voidedAt', x.voided_at, 'voidReason', x.void_reason, 'refundMethod', x.refund_method,
             'voidedBy', (select display_name from public.profiles where user_id = x.voided_by))
             order by x.closed_at desc)
      from (select * from public.bills
             where branch_id = br.id and status in ('paid', 'voided') and closed_at >= v_from
               and closed_at < ((v_from at time zone br.timezone) + interval '1 day') at time zone br.timezone
             order by closed_at desc limit 500) x
      left join public.table_sessions s on s.id = x.session_id), '[]'::jsonb);
end $function$;
revoke execute on function public.branch_day_bills(uuid, date) from public, anon;
grant execute on function public.branch_day_bills(uuid, date) to authenticated;

-- A bill staff can no longer see cannot be invoiced by its id either.
CREATE OR REPLACE FUNCTION public.issue_tax_invoice(p_bill uuid, p_buyer jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b      public.bills;
  t      public.tenants;
  br     public.branches;
  p      record;
  inv    public.tax_invoices;
  v_period text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  seq    int;
  bcode  text := coalesce(nullif(trim(p_buyer ->> 'branchCode'), ''), '00000');
  scode  text;
begin
  select * into b from public.bills where id = p_bill;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.read') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.branch_id, 'bill.settle') then
    raise exception 'ไม่มีสิทธิ์ออกใบกำกับภาษี' using errcode = '42501';
  end if;
  if b.status <> 'open' and coalesce(b.closed_at, b.opened_at) < (app.my_history_since() ->> b.branch_id::text)::timestamptz then
    raise exception 'บิลเก่าให้ผู้จัดการออกใบกำกับภาษี' using errcode = 'PT403';
  end if;

  -- Reprint: one invoice per bill.
  select * into inv from public.tax_invoices where bill_id = b.id;
  if found then
    return to_jsonb(inv);
  end if;

  if b.status <> 'paid' then
    raise exception 'ออกใบกำกับภาษีได้เมื่อชำระเงินครบแล้ว' using errcode = 'P0001';
  end if;
  select * into t from public.tenants where id = b.tenant_id;
  select * into br from public.branches where id = b.branch_id;
  select * into p from app.bill_policy(b.branch_id);
  if not t.vat_registered or t.tax_id is null or coalesce(br.settings -> 'tax' ->> 'address', '') = '' then
    raise exception 'ร้านยังไม่ได้ตั้งค่าข้อมูลภาษี (จด VAT, เลขผู้เสียภาษี, ที่อยู่สาขา)' using errcode = 'P0001';
  end if;
  if p.vat_mode = 'none' then
    raise exception 'สาขานี้ไม่ได้คิด VAT' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_buyer ->> 'name', ''))) not between 1 and 200
     or length(trim(coalesce(p_buyer ->> 'address', ''))) not between 1 and 500 then
    raise exception 'กรอกชื่อและที่อยู่ผู้ซื้อ' using errcode = 'P0001';
  end if;
  if not app.valid_thai_tax_id(coalesce(p_buyer ->> 'taxId', '')) then
    raise exception 'เลขประจำตัวผู้เสียภาษีของผู้ซื้อไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if bcode !~ '^\d{5}$' then
    raise exception 'รหัสสาขาของผู้ซื้อต้องเป็นตัวเลข 5 หลัก (สำนักงานใหญ่ = 00000)' using errcode = 'P0001';
  end if;

  -- Gap-free running number: the counter row stays locked until commit.
  insert into public.tax_invoice_counters (tenant_id, branch_id, period, last)
  values (b.tenant_id, b.branch_id, v_period, 1)
  on conflict (branch_id, period) do update set last = public.tax_invoice_counters.last + 1
  returning last into seq;

  scode := coalesce(nullif(br.settings -> 'tax' ->> 'branchCode', ''), '00000');
  insert into public.tax_invoices
    (tenant_id, branch_id, bill_id, number, seller, buyer, subtotal, discount, service_charge, vat, total, vat_mode, issued_by)
  values (
    b.tenant_id, b.branch_id, b.id,
    'TI-' || br.code || '-' || v_period || '-' || lpad(seq::text, 5, '0'),
    jsonb_build_object('name', coalesce(t.legal_name, t.name), 'taxId', t.tax_id, 'branchCode', scode,
                       'address', br.settings -> 'tax' ->> 'address'),
    jsonb_build_object('name', trim(p_buyer ->> 'name'), 'taxId', p_buyer ->> 'taxId', 'branchCode', bcode,
                       'address', trim(p_buyer ->> 'address')),
    b.subtotal, b.discount, b.service_charge, b.vat, b.total, p.vat_mode, auth.uid())
  returning * into inv;

  -- The bill is now invoiced: record that on the bill too (it was reserved for this).
  update public.bills set tax_invoice = jsonb_build_object('id', inv.id, 'number', inv.number) where id = b.id;
  return to_jsonb(inv);
end $function$;
