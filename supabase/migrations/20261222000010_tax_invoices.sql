-- =============================================================================
-- Full tax invoices (ใบกำกับภาษีเต็มรูป) for paid bills.
--
--  * Only for VAT-registered shops with a tax id and the branch's tax address
--    (branches.settings.tax = {"address": ..., "branchCode": "00000"}).
--  * Numbers run without gaps per branch and month: TI-<branch code>-YYMM-00001.
--    The counter row is locked while issuing, so two cashiers can't get the
--    same number, and a failed issue rolls the number back.
--  * One invoice per bill; issuing again returns the same invoice (reprint).
--  * Seller details are copied onto the invoice, so later edits to the shop's
--    details don't change invoices already given to customers.
-- =============================================================================

alter table public.tenants add column legal_name text;
grant update (legal_name) on public.tenants to authenticated;

create table public.tax_invoices (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  branch_id  uuid not null,
  bill_id    uuid not null unique,
  number     text not null,
  seller     jsonb not null,
  buyer      jsonb not null,
  subtotal   numeric(12, 2) not null,
  discount   numeric(12, 2) not null,
  service_charge numeric(12, 2) not null,
  vat        numeric(12, 2) not null,
  total      numeric(12, 2) not null,
  vat_mode   text not null,
  issued_by  uuid references auth.users (id),
  issued_at  timestamptz not null default now(),
  unique (tenant_id, number),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id),
  foreign key (bill_id, tenant_id)   references public.bills (id, tenant_id)
);
create index on public.tax_invoices (branch_id, issued_at desc);

create table public.tax_invoice_counters (
  tenant_id uuid not null,
  branch_id uuid not null,
  period    text not null,
  last      int  not null default 0,
  primary key (branch_id, period),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id)
);

alter table public.tax_invoices enable row level security;
alter table public.tax_invoice_counters enable row level security;
create policy "read tax invoices" on public.tax_invoices for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')));
revoke all on public.tax_invoices, public.tax_invoice_counters from anon;
revoke insert, update, delete on public.tax_invoices from authenticated;
revoke all on public.tax_invoice_counters from authenticated;

create trigger audit after insert or update or delete on public.tax_invoices
  for each row execute function app.audit();

-- Thai 13-digit tax / national id with its check digit.
create or replace function app.valid_thai_tax_id(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p ~ '^\d{13}$'
     and (11 - (select sum(substr(p, i, 1)::int * (14 - i)) from generate_series(1, 12) i) % 11) % 10
         = substr(p, 13, 1)::int
$$;

-- p_buyer: {"name", "taxId", "address", "branchCode"?}
create or replace function public.issue_tax_invoice(p_bill uuid, p_buyer jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
end $$;

revoke execute on function public.issue_tax_invoice from public, anon;
grant execute on function public.issue_tax_invoice to authenticated;
revoke execute on function app.valid_thai_tax_id from public, anon, authenticated;

create or replace function public.session_checkout(p_session uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'session', jsonb_build_object(
      'id', s.id, 'label', s.label, 'status', s.status, 'branchId', s.branch_id,
      'guestsAdult', s.guests_adult, 'guestsChild', s.guests_child, 'openedAt', s.opened_at,
      'atTable', exists (select 1 from public.table_session_tables st where st.session_id = s.id)),
    'branch', (select jsonb_build_object(
                 'name', b.name,
                 'promptPayId', b.settings -> 'payment' ->> 'promptPayId',
                 'billing', coalesce(b.settings -> 'billing', '{}'))
                 from public.branches b where b.id = s.branch_id),
    'shopName', (select t.name from public.tenants t where t.id = s.tenant_id),
    -- Full tax invoices need a VAT-registered shop with its tax details set.
    'taxInvoices', (select t.vat_registered and t.tax_id is not null
                           and coalesce(b.settings -> 'tax' ->> 'address', '') <> ''
                      from public.tenants t join public.branches b on b.tenant_id = t.id
                     where t.id = s.tenant_id and b.id = s.branch_id),
    'unbilledCount', (select count(*) from public.orders o join public.order_items i on i.order_id = o.id
                       where o.session_id = s.id and i.status <> 'voided' and not i.buffet_included
                         and i.qty > coalesce((select sum(l.qty) from public.bill_lines l join public.bills bb on bb.id = l.bill_id
                                                where l.order_item_id = i.id and bb.status <> 'voided'), 0)),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'status', b.status, 'subtotal', b.subtotal, 'discount', b.discount,
               'discountReason', b.discount_reason, 'serviceCharge', b.service_charge, 'vat', b.vat,
               'total', b.total, 'openedAt', b.opened_at, 'closedAt', b.closed_at,
               'paid', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'confirmed'),
               'pending', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'pending'),
               'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                           'id', l.id, 'description', l.description, 'qty', l.qty, 'unitPrice', l.unit_price,
                           'amount', l.amount, 'kind', l.kind) order by l.kind desc, l.description, l.id), '[]')
                           from public.bill_lines l where l.bill_id = b.id),
               'taxInvoice', (select jsonb_build_object('id', ti.id, 'number', ti.number, 'issuedAt', ti.issued_at,
                                                        'buyerName', ti.buyer ->> 'name')
                                from public.tax_invoices ti where ti.bill_id = b.id),
               'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', p.id, 'method', p.method, 'amount', p.amount, 'status', p.status,
                              'reference', p.reference, 'createdAt', p.created_at) order by p.created_at), '[]')
                              from public.payments p where p.bill_id = b.id)
             ) order by b.opened_at, b.id)
        from public.bills b where b.session_id = s.id and b.status <> 'voided'
    ), '[]')
  )
    from public.table_sessions s where s.id = p_session
$$;

