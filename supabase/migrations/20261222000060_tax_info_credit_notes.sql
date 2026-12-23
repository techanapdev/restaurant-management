-- =============================================================================
-- Shop tax details and credit notes (ใบลดหนี้) for full tax invoices.
--
--  Tax details
--  * set_tax_info() is the only way in: VAT registration, registered name, tax id
--    (tenants) and each branch's tax branch number and address
--    (branches.settings.tax). Needs tenant.update; settings.manage may look.
--  * A change of VAT registration is refused while any bill is open, so no bill is
--    ever half on the old rule and half on the new. Closed bills are not touched.
--    Not registered: every branch stops charging VAT, and cannot start again
--    until the shop is registered. Registered: branches that charged none start
--    at "included in the price", 7 %.
--  * Shops that have not saved this page yet (tax_info_at is null) work as before.
--  * A bill remembers the VAT mode and rate it was charged with, and the invoice
--    copies those instead of the branch's current ones.
--
--  Credit notes
--  * Against one full tax invoice, for all or part of it, never more than it in
--    total (the invoice row is locked). Numbers run like invoice numbers:
--    CN-<branch code>-YYMM-00001. Never changed or deleted.
--  * Managers only (order.void + bill.settle, rank of a branch manager or above).
--  * The money goes back on the day the note is issued: it comes off that day's
--    totals, and cash also leaves the open drawer as a pay-out. A closed day can
--    not take a new note, so closed days never change.
-- =============================================================================

alter table public.tenants add column tax_info_at timestamptz;
revoke update (vat_registered, tax_id, legal_name) on public.tenants from authenticated;

alter table public.bills
  add column vat_mode text check (vat_mode in ('none', 'inclusive', 'exclusive')),
  add column vat_rate numeric(6, 4) check (vat_rate between 0 and 1);

-- Bills so far: those closed without VAT must never get a tax invoice, whatever the branch charges
-- later. (The rest are worked out from their totals.) Not a change anyone made: no audit rows.
alter table public.bills disable trigger user;
update public.bills set vat_mode = 'none', vat_rate = 0 where status <> 'open' and vat = 0 and total > 0;
update public.bills b set vat_mode = p.vat_mode, vat_rate = p.vat_rate
  from public.branches br cross join lateral app.bill_policy(br.id) p where br.id = b.branch_id and b.status = 'open';
alter table public.bills enable trigger user;

-- Totals are always written together, from the branch's policy of that moment.
create or replace function app.bill_vat_policy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'open' then
    select p.vat_mode, p.vat_rate into new.vat_mode, new.vat_rate from app.bill_policy(new.branch_id) p;
  end if;
  return new;
end $$;
create trigger bills_vat_policy before insert or update of vat on public.bills
  for each row execute function app.bill_vat_policy();

alter table public.tax_invoices
  add column vat_rate numeric(6, 4),
  add unique (id, tenant_id);
update public.tax_invoices i set vat_rate = coalesce((select nullif(p.vat_rate, 0) from app.bill_policy(i.branch_id) p), 0.07);

-- Issued documents stay as they were given to the customer.
create or replace function app.refuse_issued_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'เอกสารภาษีที่ออกแล้วแก้ไขหรือลบไม่ได้' using errcode = 'P0001';
end $$;
create trigger issued_only before update or delete on public.tax_invoices
  for each row execute function app.refuse_issued_change();

-- -----------------------------------------------------------------------------
-- Tax details
-- -----------------------------------------------------------------------------

-- What is still needed before this branch can issue full tax invoices.
create or replace function app.tax_missing(p_branch uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
           case when not t.vat_registered then 'vat' end,
           case when trim(coalesce(t.legal_name, '')) = '' then 'legalName' end,
           case when not app.valid_thai_tax_id(coalesce(t.tax_id, '')) then 'taxId' end,
           case when trim(coalesce(b.settings -> 'tax' ->> 'address', '')) = '' then 'address' end,
           -- A shop with one branch is its own head office until it says otherwise.
           case when coalesce(b.settings -> 'tax' ->> 'branchCode', '') = ''
                     and (select count(*) from public.branches x where x.tenant_id = t.id and x.active) > 1 then 'branchCode' end
         ], null)
    from public.branches b join public.tenants t on t.id = b.tenant_id
   where b.id = p_branch
$$;
create or replace function app.tax_missing_text(p_missing text[]) returns text
language sql immutable set search_path = '' as $$
  select string_agg(case m when 'vat' then 'การจด VAT' when 'legalName' then 'ชื่อที่จดทะเบียน' when 'taxId' then 'เลขผู้เสียภาษี'
                           when 'address' then 'ที่อยู่สาขา' when 'branchCode' then 'เลขที่สาขา' end, ', ')
    from unnest(p_missing) m
$$;

create or replace function app.guard_branch_tax() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old jsonb := case when tg_op = 'UPDATE' then old.settings end;
begin
  if app.is_client_write() and coalesce(new.settings -> 'tax', '{}') <> coalesce(v_old -> 'tax', '{}') then
    raise exception 'แก้ข้อมูลภาษีได้ที่หน้า ข้อมูลภาษี' using errcode = 'PT403';
  end if;
  if tg_op = 'UPDATE' and (new.settings -> 'billing') is not distinct from (v_old -> 'billing') then
    return new;
  end if;
  if coalesce(new.settings -> 'billing' ->> 'vatMode', 'inclusive') <> 'none'
     and exists (select 1 from public.tenants where id = new.tenant_id and tax_info_at is not null and not vat_registered) then
    if tg_op = 'UPDATE' then
      raise exception 'ร้านบันทึกไว้ว่าไม่ได้จด VAT จึงคิด VAT ไม่ได้ เจ้าของร้านแก้ได้ที่เมนู ข้อมูลภาษี' using errcode = 'P0001';
    end if;
    new.settings := coalesce(new.settings, '{}')
      || jsonb_build_object('billing', coalesce(nullif(new.settings -> 'billing', 'null'), '{}') || '{"vatMode":"none"}');
  end if;
  return new;
end $$;
create trigger branches_guard_tax before insert or update of settings on public.branches
  for each row execute function app.guard_branch_tax();

create or replace function public.tax_info(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.can_at(p_tenant, null, 'tenant.update') or app.can_at(p_tenant, null, 'settings.manage')) then
    raise exception 'ไม่พบร้าน' using errcode = 'PT404';
  end if;
  return (
    select jsonb_build_object(
      'vatRegistered', t.vat_registered, 'savedAt', t.tax_info_at,
      'legalName', coalesce(t.legal_name, ''), 'taxId', coalesce(t.tax_id, ''), 'shopName', t.name,
      'canEdit', app.can_at(p_tenant, null, 'tenant.update'),
      'openBills', (select count(*) from public.bills x where x.tenant_id = t.id and x.status = 'open'),
      'branches', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', b.id, 'name', b.name,
                 'branchCode', coalesce(b.settings -> 'tax' ->> 'branchCode', ''),
                 'address', coalesce(b.settings -> 'tax' ->> 'address', ''),
                 'vatMode', p.vat_mode, 'vatRate', p.vat_rate,
                 'openBills', (select count(*) from public.bills x where x.branch_id = b.id and x.status = 'open'),
                 'missing', to_jsonb(app.tax_missing(b.id))) order by b.created_at, b.name)
          from public.branches b cross join lateral app.bill_policy(b.id) p
         where b.tenant_id = t.id and b.active), '[]'::jsonb))
      from public.tenants t where t.id = p_tenant);
end $$;

-- p_info: {"vatRegistered", "legalName", "taxId", "branches": [{"id", "branchCode", "address"}]}
create or replace function public.set_tax_info(p_tenant uuid, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t      public.tenants;
  v_reg  boolean;
  v_name text := trim(coalesce(p_info ->> 'legalName', ''));
  v_tax  text := regexp_replace(coalesce(p_info ->> 'taxId', ''), '[\s-]', '', 'g');
  v_open int;
  x      record;
begin
  if not app.can_at(p_tenant, null, 'tenant.update') then
    if app.can_at(p_tenant, null, 'tenant.read') then
      raise exception 'เฉพาะเจ้าของร้านแก้ข้อมูลภาษีได้' using errcode = 'PT403';
    end if;
    raise exception 'ไม่พบร้าน' using errcode = 'PT404';
  end if;
  if jsonb_typeof(p_info -> 'vatRegistered') is distinct from 'boolean' then
    raise exception 'เลือกว่าร้านจด VAT หรือไม่' using errcode = 'P0001';
  end if;
  v_reg := (p_info ->> 'vatRegistered')::boolean;
  if length(v_name) > 200 then
    raise exception 'ชื่อที่จดทะเบียนยาวเกินไป' using errcode = 'P0001';
  end if;
  if v_tax <> '' and not app.valid_thai_tax_id(v_tax) then
    raise exception 'เลขประจำตัวผู้เสียภาษีของร้านไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if v_reg and (v_name = '' or v_tax = '') then
    raise exception 'ร้านที่จด VAT ต้องกรอกชื่อที่จดทะเบียนและเลขผู้เสียภาษี' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_info -> 'branches', '[]')) <> 'array' then
    raise exception 'ข้อมูลสาขาไม่ถูกต้อง' using errcode = 'P0001';
  end if;

  select * into t from public.tenants where id = p_tenant for no key update;
  -- New bills refer to their branch, so this lock holds them back until we are done.
  perform 1 from public.branches where tenant_id = p_tenant order by id for update;

  if v_reg <> t.vat_registered
     or (not v_reg and exists (select 1 from public.branches b cross join lateral app.bill_policy(b.id) p
                                where b.tenant_id = p_tenant and p.vat_mode <> 'none')) then
    select count(*) into v_open from public.bills where tenant_id = p_tenant and status = 'open';
    if v_open > 0 then
      raise exception 'ยังมีบิลที่ยังไม่ปิด % บิล ปิดบิลให้หมดก่อนเปลี่ยนเรื่อง VAT', v_open using errcode = 'P0001';
    end if;
  end if;

  update public.tenants
     set vat_registered = v_reg, legal_name = nullif(v_name, ''), tax_id = nullif(v_tax, ''), tax_info_at = now()
   where id = p_tenant;

  if not v_reg then
    update public.branches b
       set settings = coalesce(settings, '{}')
             || jsonb_build_object('billing', coalesce(nullif(settings -> 'billing', 'null'), '{}') || '{"vatMode":"none"}')
     where tenant_id = p_tenant and coalesce(settings -> 'billing' ->> 'vatMode', 'inclusive') <> 'none';
  elsif not t.vat_registered then
    update public.branches b
       set settings = settings || jsonb_build_object('billing', (settings -> 'billing') || jsonb_build_object(
             'vatMode', 'inclusive', 'vatRate', coalesce(nullif((settings -> 'billing' ->> 'vatRate')::numeric, 0), 0.07)))
     where tenant_id = p_tenant and settings -> 'billing' ->> 'vatMode' = 'none';
  end if;

  for x in select e ->> 'id' as id, trim(coalesce(e ->> 'branchCode', '')) as code, trim(coalesce(e ->> 'address', '')) as address
             from jsonb_array_elements(coalesce(p_info -> 'branches', '[]')) e loop
    if x.code <> '' and x.code !~ '^\d{5}$' then
      raise exception 'เลขที่สาขาต้องเป็นตัวเลข 5 หลัก (สำนักงานใหญ่ = 00000)' using errcode = 'P0001';
    end if;
    if length(x.address) > 500 then
      raise exception 'ที่อยู่ยาวเกินไป' using errcode = 'P0001';
    end if;
    update public.branches
       set settings = coalesce(settings, '{}') || jsonb_build_object('tax', coalesce(nullif(settings -> 'tax', 'null'), '{}')
                        || jsonb_build_object('branchCode', x.code, 'address', x.address))
     where id = x.id::uuid and tenant_id = p_tenant;
    if not found then
      raise exception 'ไม่พบสาขา' using errcode = 'PT404';
    end if;
  end loop;
  return public.tax_info(p_tenant);
end $$;

-- As in 0057, plus: what is missing and where to fill it in; VAT mode and rate from the bill.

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
  v_missing text[];
  v_mode text;
  v_rate numeric;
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
  v_missing := app.tax_missing(b.branch_id);
  if cardinality(v_missing) > 0 then
    raise exception 'ข้อมูลภาษีของร้านยังไม่ครบ (%) ให้เจ้าของร้านกรอกที่เมนู ร้านและทีม > ข้อมูลภาษี',
      app.tax_missing_text(v_missing) using errcode = 'P0001';
  end if;
  -- The VAT the bill was charged, not what the branch charges today.
  -- (Bills brought over from another POS have no table session and no mode.)
  if coalesce(b.vat_mode, case when b.vat = 0 and b.session_id is null then 'none' end, (select x.vat_mode from app.bill_policy(b.branch_id) x)) = 'none' then
    raise exception 'บิลนี้ไม่ได้คิด VAT จึงออกใบกำกับภาษีไม่ได้' using errcode = 'P0001';
  end if;
  v_mode := coalesce(b.vat_mode, case when b.total = b.subtotal - b.discount + b.service_charge then 'inclusive' else 'exclusive' end);
  v_rate := coalesce(b.vat_rate, (select nullif(x.vat_rate, 0) from app.bill_policy(b.branch_id) x), 0.07);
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
    (tenant_id, branch_id, bill_id, number, seller, buyer, subtotal, discount, service_charge, vat, total, vat_mode, vat_rate, issued_by)
  values (
    b.tenant_id, b.branch_id, b.id,
    'TI-' || br.code || '-' || v_period || '-' || lpad(seq::text, 5, '0'),
    jsonb_build_object('name', t.legal_name, 'taxId', t.tax_id, 'branchCode', scode,
                       'address', br.settings -> 'tax' ->> 'address'),
    jsonb_build_object('name', trim(p_buyer ->> 'name'), 'taxId', p_buyer ->> 'taxId', 'branchCode', bcode,
                       'address', trim(p_buyer ->> 'address')),
    b.subtotal, b.discount, b.service_charge, b.vat, b.total, v_mode, v_rate, auth.uid())
  returning * into inv;

  -- The bill is now invoiced: record that on the bill too (it was reserved for this).
  update public.bills set tax_invoice = jsonb_build_object('id', inv.id, 'number', inv.number) where id = b.id;
  return to_jsonb(inv);
end $function$;

-- -----------------------------------------------------------------------------
-- Credit notes
-- -----------------------------------------------------------------------------

create table public.credit_notes (
  id              uuid primary key,
  tenant_id       uuid not null,
  branch_id       uuid not null,
  bill_id         uuid not null,
  invoice_id      uuid not null,
  number          text not null,
  seller          jsonb not null,
  buyer           jsonb not null,
  invoice_number  text not null,
  invoice_date    timestamptz not null,
  -- Values before VAT: the invoice's, what earlier notes already took off, and what is right now.
  original_value  numeric(12, 2) not null,
  credited_before numeric(12, 2) not null,
  correct_value   numeric(12, 2) not null check (correct_value >= 0),
  difference      numeric(12, 2) not null check (difference >= 0),
  vat             numeric(12, 2) not null check (vat >= 0),
  total           numeric(12, 2) not null check (total > 0),
  vat_rate        numeric(6, 4) not null,
  reason          text not null check (length(trim(reason)) between 1 and 200),
  refund_method   public.payment_method not null check (refund_method <> 'other'),
  -- The pay-out from the drawer, for cash.
  cash_movement_id uuid references public.cash_movements (id),
  issued_by       uuid not null references auth.users (id),
  issued_at       timestamptz not null default now(),
  unique (tenant_id, number),
  foreign key (branch_id, tenant_id)  references public.branches (id, tenant_id),
  foreign key (bill_id, tenant_id)    references public.bills (id, tenant_id),
  foreign key (invoice_id, tenant_id) references public.tax_invoices (id, tenant_id),
  check (total = difference + vat),
  check (correct_value = original_value - credited_before - difference),
  check ((refund_method = 'cash') = (cash_movement_id is not null))
);
create index on public.credit_notes (branch_id, issued_at);
create index on public.credit_notes (bill_id);
create index on public.credit_notes (invoice_id);
create index on public.credit_notes (cash_movement_id);
create index on public.credit_notes (issued_by);

create table public.credit_note_counters (
  tenant_id uuid not null,
  branch_id uuid not null,
  period    text not null,
  last      int  not null default 0,
  primary key (branch_id, period),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id)
);
create index on public.credit_note_counters (tenant_id);

alter table public.credit_notes enable row level security;
alter table public.credit_note_counters enable row level security;
-- Like invoices: whoever may see the bill.
create policy "read credit notes" on public.credit_notes for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')) and exists (select 1 from public.bills b where b.id = bill_id));
revoke all on public.credit_notes, public.credit_note_counters from anon, authenticated;
grant select on public.credit_notes to authenticated;

create trigger audit after insert or update or delete on public.credit_notes
  for each row execute function app.audit();
create trigger issued_only before update or delete on public.credit_notes
  for each row execute function app.refuse_issued_change();

-- The VAT inside a refund of p_amount (VAT included), after p_before was already
-- credited. Running totals, so that notes adding up to the invoice also add up to
-- its VAT. Mirrors creditSplit in packages/restaurant (pgTAP checks parity).
create or replace function app.credit_vat(p_total numeric, p_vat numeric, p_before numeric, p_amount numeric) returns numeric
language sql immutable set search_path = '' as $$
  select round(p_vat * (p_before + p_amount) / p_total, 2) - round(p_vat * p_before / p_total, 2)
$$;

create or replace function public.issue_credit_note(
  p_id uuid, p_bill uuid, p_amount numeric, p_reason text, p_refund_method public.payment_method
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b        public.bills;
  inv      public.tax_invoices;
  n        public.credit_notes;
  v_reason text := left(trim(coalesce(p_reason, '')), 200);
  v_period text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  v_code   text;
  v_before numeric;
  v_net    numeric;
  v_vat    numeric;
  v_drawer uuid;
  v_move   uuid;
  v_seq    int;
  v_number text;
begin
  select * into b from public.bills where id = p_bill;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.read') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  if not (app.can_at(b.tenant_id, b.branch_id, 'order.void') and app.can_at(b.tenant_id, b.branch_id, 'bill.settle')
          and app.my_rank_at(b.tenant_id, b.branch_id) >= (select rank from public.roles where key = 'branch_manager')) then
    raise exception 'ออกใบลดหนี้ได้เฉพาะผู้จัดการ' using errcode = 'PT403';
  end if;

  -- One note at a time per invoice.
  select * into inv from public.tax_invoices where bill_id = b.id for update;
  if not found then
    raise exception 'บิลนี้ยังไม่มีใบกำกับภาษีเต็มรูป จึงออกใบลดหนี้ไม่ได้' using errcode = 'P0001';
  end if;
  select * into n from public.credit_notes where id = p_id;
  if found then
    if n.invoice_id <> inv.id then
      raise exception 'credit note id already used' using errcode = '23505';
    end if;
    return to_jsonb(n); -- a retried request
  end if;
  if b.status <> 'paid' then
    raise exception 'ออกใบลดหนี้ได้เฉพาะบิลที่ชำระแล้ว' using errcode = 'P0001';
  end if;
  if v_reason = '' then
    raise exception 'ระบุเหตุผลที่ลดหนี้' using errcode = 'P0001';
  end if;
  if p_refund_method is null or p_refund_method = 'other' then
    raise exception 'เลือกวิธีคืนเงิน' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'ยอดลดหนี้ไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  select coalesce(sum(total), 0), coalesce(sum(difference), 0) into v_before, v_net from public.credit_notes where invoice_id = inv.id;
  if v_before + p_amount > inv.total then
    raise exception 'ลดหนี้ได้อีกไม่เกิน % บาท', to_char(inv.total - v_before, 'FM999,999,990.00') using errcode = 'P0001';
  end if;

  -- Wait for a day close in progress (it locks the branch), then look.
  select code into v_code from public.branches where id = b.branch_id for no key update;
  if exists (select 1 from public.day_closes where branch_id = b.branch_id and business_date = app.branch_today(b.branch_id)) then
    raise exception 'ปิดรอบวันนี้แล้ว ออกใบลดหนี้ได้อีกครั้งในวันถัดไป' using errcode = 'P0001';
  end if;

  insert into public.credit_note_counters (tenant_id, branch_id, period, last)
  values (b.tenant_id, b.branch_id, v_period, 1)
  on conflict (branch_id, period) do update set last = public.credit_note_counters.last + 1
  returning last into v_seq;
  v_number := 'CN-' || v_code || '-' || v_period || '-' || lpad(v_seq::text, 5, '0');

  if p_refund_method = 'cash' then
    select id into v_drawer from public.cash_drawer_sessions
     where branch_id = b.branch_id and closed_at is null for update;
    if v_drawer is null then
      raise exception 'เปิดลิ้นชักก่อนคืนเงินสด' using errcode = 'P0001';
    end if;
    v_move := gen_random_uuid();
    insert into public.cash_movements (id, tenant_id, branch_id, drawer_id, kind, amount, reason, created_by)
    values (v_move, b.tenant_id, b.branch_id, v_drawer, 'pay_out', p_amount, 'คืนเงินตามใบลดหนี้ ' || v_number, auth.uid());
  end if;

  v_vat := app.credit_vat(inv.total, inv.vat, v_before, p_amount);
  insert into public.credit_notes
    (id, tenant_id, branch_id, bill_id, invoice_id, number, seller, buyer, invoice_number, invoice_date,
     original_value, credited_before, correct_value, difference, vat, total, vat_rate, reason, refund_method, cash_movement_id, issued_by)
  values
    (p_id, b.tenant_id, b.branch_id, b.id, inv.id, v_number, inv.seller, inv.buyer, inv.number, inv.issued_at,
     inv.total - inv.vat, v_net, inv.total - inv.vat - v_net - (p_amount - v_vat), p_amount - v_vat, v_vat, p_amount, coalesce(inv.vat_rate, 0.07),
     v_reason, p_refund_method, v_move, auth.uid())
  returning * into n;

  perform app.notify_owners(b.tenant_id, 'credit_note', 'ออกใบลดหนี้',
    format('%s · %s · ฿%s · %s', (select name from public.branches where id = b.branch_id), v_number,
           to_char(p_amount, 'FM999,999,990.00'), v_reason),
    format('/t/%s/b/%s/day-close', b.tenant_id, b.branch_id));
  return to_jsonb(n);
end $$;

-- -----------------------------------------------------------------------------
-- Totals: as before, with credit notes taken off on the day they were issued
-- -----------------------------------------------------------------------------

alter table public.day_closes
  add column credit_notes_count int not null default 0,
  add column credit_notes_total numeric(12, 2) not null default 0;

CREATE OR REPLACE FUNCTION app.day_totals(p_branch uuid, p_date date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with b as (
    select id, (p_date::timestamp at time zone timezone) as since,
           ((p_date + 1)::timestamp at time zone timezone) as until
      from public.branches where id = p_branch
  ),
  back as (
    select r.method, sum(r.amount) as amount from b cross join lateral app.bill_refunds(b.id, b.since, b.until) r group by r.method
  ),
  notes as (
    select n.refund_method as method, count(*) as n, sum(n.total) as amount
      from b join public.credit_notes n on n.branch_id = b.id and n.issued_at >= b.since and n.issued_at < b.until
     group by n.refund_method
  ),
  pay as (
    select m.method::text as method,
           coalesce(sum(p.amount), 0) - coalesce((select k.amount from back k where k.method = m.method), 0)
             - coalesce((select k.amount from notes k where k.method = m.method), 0) as amount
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
    -- Already taken off byMethod and paymentsTotal; shown on their own as well.
    'creditNotesCount', (select coalesce(sum(n), 0) from notes),
    'creditNotesTotal', (select coalesce(sum(amount), 0) from notes),
    'billsCount', (select count(*) from public.bills x
                    where x.branch_id = b.id and x.status = 'paid' and x.closed_at >= b.since and x.closed_at < b.until),
    'discountsTotal', (select coalesce(sum(x.discount), 0) from public.bills x
                        where x.branch_id = b.id and x.status = 'paid' and x.closed_at >= b.since and x.closed_at < b.until),
    'voidsCount', (select count(*) from public.order_items i
                    where i.branch_id = b.id and i.status = 'voided' and i.status_at >= b.since and i.status_at < b.until),
    'voidsTotal', (select coalesce(sum(i.qty * i.unit_price), 0) from public.order_items i
                    where i.branch_id = b.id and i.status = 'voided' and i.status_at >= b.since and i.status_at < b.until))
    from b
$function$;

CREATE OR REPLACE FUNCTION public.close_day(p_branch uuid, p_business_date date DEFAULT NULL::date, p_counted numeric DEFAULT NULL::numeric, p_denominations jsonb DEFAULT NULL::jsonb, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                                 payments_total, bills_count, discounts_total, voids_count, voids_total,
                                 credit_notes_count, credit_notes_total, note, closed_by)
  values (v_tenant, p_branch, v_date, (t ->> 'periodStart')::timestamptz, (t ->> 'periodEnd')::timestamptz, t -> 'byMethod',
          (t ->> 'paymentsTotal')::numeric, (t ->> 'billsCount')::int, (t ->> 'discountsTotal')::numeric,
          (t ->> 'voidsCount')::int, (t ->> 'voidsTotal')::numeric,
          (t ->> 'creditNotesCount')::int, (t ->> 'creditNotesTotal')::numeric, nullif(trim(left(p_note, 500)), ''), auth.uid())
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
end $function$;

CREATE OR REPLACE FUNCTION public.day_close_history(p_branch uuid, p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                 'creditNotesCount', c.credit_notes_count, 'creditNotesTotal', c.credit_notes_total,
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
end $function$;

CREATE OR REPLACE FUNCTION public.branch_day_bills(p_branch uuid, p_date date DEFAULT NULL::date)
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
             'credited', (select coalesce(sum(n.total), 0) from public.credit_notes n where n.bill_id = x.id),
             'voidedAt', x.voided_at, 'voidReason', x.void_reason, 'refundMethod', x.refund_method,
             'voidedBy', (select display_name from public.profiles where user_id = x.voided_by))
             order by x.closed_at desc)
      from (select * from public.bills
             where branch_id = br.id and status in ('paid', 'voided') and closed_at >= v_from
               and closed_at < ((v_from at time zone br.timezone) + interval '1 day') at time zone br.timezone
             order by closed_at desc limit 500) x
      left join public.table_sessions s on s.id = x.session_id), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.branch_today(p_branch uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with b as (
    select id, timezone, app.day_start(timezone) as since from public.branches
     where id = p_branch and app.can_at(tenant_id, id, 'report.read')
  )
  select jsonb_build_object(
    'since', b.since,
    'sales', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid' and closed_at >= b.since)
             - (select coalesce(sum(total), 0) from public.credit_notes where branch_id = b.id and issued_at >= b.since),
    'sales_same_time_yesterday', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid'
                 and closed_at >= b.since - interval '1 day' and closed_at < now() - interval '1 day')
             - (select coalesce(sum(total), 0) from public.credit_notes
                 where branch_id = b.id and issued_at >= b.since - interval '1 day' and issued_at < now() - interval '1 day'),
    'hourly', (
      select jsonb_agg(jsonb_build_object('hour', h, 'sales', coalesce(s.sales, 0)) order by h)
        from generate_series(0, 23) h
        left join (select extract(hour from closed_at at time zone b.timezone)::int as hour, sum(total) as sales
                     from public.bills
                    where branch_id = b.id and status = 'paid' and closed_at >= b.since
                    group by 1) s on s.hour = h),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select method, sum(amount) as amount
                from (select method, amount from public.payments
                       where branch_id = b.id and status = 'confirmed' and created_at >= b.since
                         and not exists (select 1 from public.bills v where v.id = bill_id and v.status = 'voided')
                      union all
                      select refund_method, -total from public.credit_notes where branch_id = b.id and issued_at >= b.since) x
               group by method having sum(amount) > 0) t
    ), '[]'),
    'bills_paid', (select count(*) from public.bills
                    where branch_id = b.id and status = 'paid' and closed_at >= b.since),
    'bills_open', (select count(*) from public.bills where branch_id = b.id and status = 'open'),
    'open_sessions', (select count(*) from public.table_sessions where branch_id = b.id and status <> 'closed'),
    'guests_seated', (select coalesce(sum(guests_adult + guests_child), 0) from public.table_sessions
                       where branch_id = b.id and status <> 'closed'),
    'pending_payments', (select count(*) from public.payments where branch_id = b.id and status = 'pending'),
    'kitchen_backlog', (select count(*) from public.order_items
                         where branch_id = b.id and status in ('pending', 'sent', 'preparing')),
    'ready_to_serve', (select count(*) from public.order_items where branch_id = b.id and status = 'ready'),
    'voided_items', (select count(*) from public.order_items
                      where branch_id = b.id and status = 'voided' and status_at >= b.since),
    'staff_assigned', (select count(distinct user_id) from public.role_assignments
                        where branch_id = b.id and starts_at <= now() and (ends_at is null or ends_at > now())),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'sales', sales) order by qty desc, name)
        from (select coalesce(mi.name, g.name) as name, g.qty, g.sales
                from (select oi.menu_item_id, min(oi.name) as name, sum(oi.qty)::int as qty,
                             sum(oi.qty * oi.unit_price) as sales
                        from public.order_items oi
                       where oi.branch_id = b.id and oi.status <> 'voided' and oi.created_at >= b.since
                       group by oi.menu_item_id, case when oi.menu_item_id is null then oi.name end) g
                left join public.menu_items mi on mi.id = g.menu_item_id
               order by 2 desc, 1 limit 5) t
    ), '[]')
  )
  from b
$function$;

CREATE OR REPLACE FUNCTION public.brand_overview(p_tenant uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with params as (select greatest(least(p_days, 90), 1) as days),
  br as (
    select b.id, b.name, b.code, b.active, b.timezone, app.day_start(b.timezone) as today,
           app.day_start(b.timezone) - make_interval(days => p.days - 1) as since,
           app.day_start(b.timezone) - make_interval(days => 2 * p.days - 1) as prev_since
      from public.branches b, params p
     where b.tenant_id = p_tenant and app.can_at(p_tenant, b.id, 'report.read')
  ),
  paid as (
    select bl.total, bl.closed_at, br.id as branch_id, br.since, br.prev_since,
           (bl.closed_at at time zone br.timezone)::date as local_day, 1 as bill
      from public.bills bl join br on br.id = bl.branch_id
     where bl.status = 'paid' and bl.closed_at >= br.prev_since
    union all  -- credit notes come off the day they were issued
    select -n.total, n.issued_at, br.id, br.since, br.prev_since, (n.issued_at at time zone br.timezone)::date, 0
      from public.credit_notes n join br on br.id = n.branch_id
     where n.issued_at >= br.prev_since
  ),
  days as (
    select generate_series(
             (select (min(since) at time zone min(timezone))::date from br),
             (select (max(today) at time zone max(timezone))::date from br),
             interval '1 day')::date as day
  )
  select jsonb_build_object(
    'days', (select days from params),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', br.id, 'name', br.name, 'code', br.code, 'active', br.active,
               'sales_today', (select coalesce(sum(total), 0) from paid where branch_id = br.id and closed_at >= br.today),
               'sales_period', (select coalesce(sum(total), 0) from paid where branch_id = br.id and closed_at >= br.since),
               'bills_period', (select coalesce(sum(bill), 0) from paid where branch_id = br.id and closed_at >= br.since)
             ) order by br.name)
        from br
    ), '[]'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', d.day, 'sales', coalesce(s.sales, 0), 'bills', coalesce(s.bills, 0)
             ) order by d.day)
        from days d
        left join (select local_day, sum(total) as sales, sum(bill) as bills
                     from paid where closed_at >= since group by local_day) s on s.local_day = d.day
    ), '[]'),
    'previous_sales', (select coalesce(sum(total), 0) from paid where closed_at < since),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select x.method, sum(x.amount) as amount
                from (select pm.method, pm.amount
                        from public.payments pm join br on br.id = pm.branch_id
                       where pm.status = 'confirmed' and pm.created_at >= br.since
                         and not exists (select 1 from public.bills v where v.id = pm.bill_id and v.status = 'voided')
                      union all
                      select n.refund_method, -n.total from public.credit_notes n join br on br.id = n.branch_id
                       where n.issued_at >= br.since) x
               group by x.method having sum(x.amount) > 0) t
    ), '[]'),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'sales', sales) order by qty desc, name)
        from (select coalesce(mi.name, g.name) as name, g.qty, g.sales
                from (select oi.menu_item_id, min(oi.name) as name, sum(oi.qty)::int as qty,
                             sum(oi.qty * oi.unit_price) as sales
                        from public.order_items oi
                        join br on br.id = oi.branch_id
                       where oi.status <> 'voided' and oi.created_at >= br.since
                       group by oi.menu_item_id, case when oi.menu_item_id is null then oi.name end) g
                left join public.menu_items mi on mi.id = g.menu_item_id
               order by 2 desc, 1 limit 10) t
    ), '[]'),
    'quota', (select jsonb_build_object(
                'used', (select count(*) from public.branches where tenant_id = t.id and active),
                'limit', coalesce(t.branch_quota_override, p.branch_quota),
                'plan', p.name)
                from public.tenants t join public.plans p on p.key = t.plan_key where t.id = p_tenant)
  )
$function$;

revoke execute on function app.bill_vat_policy, app.refuse_issued_change, app.tax_missing, app.tax_missing_text, app.guard_branch_tax,
  app.credit_vat from public, anon, authenticated;
revoke execute on function public.tax_info, public.set_tax_info, public.issue_credit_note from public, anon;
grant execute on function public.tax_info, public.set_tax_info, public.issue_credit_note to authenticated;
