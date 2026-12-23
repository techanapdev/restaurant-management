-- Cash taken while the internet was down. The device computes the bill from its last snapshot, takes the
-- cash and sends the payment later. Here it becomes a normal bill and payment through the same functions
-- the checkout uses. Whatever does not fit (another total, a table paid elsewhere, a closed drawer) is
-- never dropped: the money was taken, so it waits here for a manager.
--
-- Counting: the bill and payment carry the time they reach the server, never an earlier one, so a day
-- that is closed keeps its figures. When the cash was really taken is kept in offline_payments.taken_at.

create table public.offline_payments (
  id              uuid primary key,           -- made on the device; also the id of the payment it becomes
  tenant_id       uuid not null,
  branch_id       uuid not null,
  session_ref     uuid not null,              -- the party as the device knew it; may never have reached us
  label           text not null default '' check (length(label) <= 80),
  drawer_id       uuid,                       -- null when the device named a drawer this branch does not have
  status          text not null check (status in ('settled', 'needs_review', 'accepted', 'handled')),
  reasons         text[] not null default '{}',
  problem         text check (length(problem) <= 500),
  amount          numeric(12,2) not null check (amount > 0),
  tendered        numeric(12,2) not null check (tendered >= amount),
  server_total    numeric(12,2),
  lines           jsonb not null default '[]',
  taken_by        uuid not null references auth.users (id),
  taken_at        timestamptz not null,
  client_taken_at timestamptz not null,
  synced_by       uuid not null references auth.users (id),
  synced_at       timestamptz not null default now(),
  device_id       text check (length(device_id) <= 64),
  bill_id         uuid,
  resolved_by     uuid references auth.users (id),
  resolved_at     timestamptz,
  resolution_note text check (length(resolution_note) <= 300),
  check (status <> 'needs_review' or cardinality(reasons) > 0),
  check ((status in ('accepted', 'handled')) = (resolved_at is not null)),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id),
  foreign key (drawer_id, tenant_id) references public.cash_drawer_sessions (id, tenant_id),
  foreign key (bill_id, tenant_id) references public.bills (id, tenant_id)
);
create index on public.offline_payments (branch_id, synced_at desc);
create index on public.offline_payments (branch_id) where status = 'needs_review';
create index on public.offline_payments (session_ref) where status = 'needs_review';
create index on public.offline_payments (drawer_id);
create index on public.offline_payments (bill_id);
create index on public.offline_payments (taken_by);
create index on public.offline_payments (synced_by);
create index on public.offline_payments (resolved_by);

alter table public.offline_payments enable row level security;
-- Managers only. The cashier's own device remembers what it is still waiting for. No client writes.
create policy "managers read offline payments" on public.offline_payments for select to authenticated
  using (branch_id in (select app.my_branch_ids('dayclose.perform')) or branch_id in (select app.my_branch_ids('report.read')));
revoke all on public.offline_payments from anon, authenticated;
grant select on public.offline_payments to authenticated;
create trigger audit after insert or update or delete on public.offline_payments
  for each row execute function app.audit();

-- What a till needs to compute the bills of the tables open now: no customers, no closed bills, no totals.
create function public.offline_cash_snapshot(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  br public.branches;
begin
  select * into br from public.branches where id = p_branch;
  if not found or not app.can_at(br.tenant_id, br.id, 'bill.settle') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'takenAt', now(),
    'tenantId', br.tenant_id,
    'branchId', br.id,
    'branchName', br.name,
    'shopName', (select name from public.tenants where id = br.tenant_id),
    'policy', (select jsonb_build_object('vatMode', p.vat_mode, 'vatRate', p.vat_rate, 'serviceChargeRate', p.service_rate)
                 from app.bill_policy(br.id) p),
    'acceptsCash', case when jsonb_typeof(br.settings -> 'paymentMethods') = 'array' and jsonb_array_length(br.settings -> 'paymentMethods') > 0
                        then br.settings -> 'paymentMethods' ? 'cash' else true end,
    'drawer', (select jsonb_build_object('id', d.id, 'openedAt', d.opened_at)
                 from public.cash_drawer_sessions d where d.branch_id = br.id and d.closed_at is null),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'label', s.label,
               'atTable', exists (select 1 from public.table_session_tables st where st.session_id = s.id),
               'openBills', (select count(*) from public.bills b where b.session_id = s.id and b.status = 'open'),
               'hasPayments', exists (
                 select 1 from public.bills b where b.session_id = s.id and b.status <> 'voided'
                    and (b.status = 'paid' or exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected'))),
               'inReview', exists (select 1 from public.offline_payments op where op.session_ref = s.id and op.status = 'needs_review'),
               'discount', (
                 select jsonb_build_object(
                          'preset', (select jsonb_build_object('kind', dp.kind, 'value', dp.value) from public.discount_presets dp where dp.id = b.discount_preset_id),
                          'manual', case when b.discount_preset_id is null then greatest(b.discount - b.points_discount - b.promotion_discount, 0) else 0 end,
                          'promotion', (select jsonb_build_object('kind', pr.kind, 'value', pr.value, 'maxDiscount', pr.max_discount, 'minSubtotal', pr.min_subtotal)
                                          from public.promotions pr where pr.id = b.promotion_id),
                          'points', b.points_redeemed > 0)
                   from public.bills b where b.session_id = s.id and b.status = 'open' order by b.opened_at, b.id limit 1),
               'buffet', (
                 select jsonb_build_object(
                          'overtime', s.due_at is not null and coalesce((bp.rules ->> 'overtime_fee_per_15min')::numeric, 0) > 0,
                          'leftover', coalesce((bp.rules ->> 'leftover_fee_per_100g')::numeric, 0) > 0,
                          'includedItemIds', (select coalesce(jsonb_agg(i.menu_item_id), '[]') from public.buffet_package_items i where i.package_id = bp.id))
                   from public.buffet_packages bp where bp.id = s.buffet_package_id),
               'lines', (
                 select coalesce(jsonb_agg(jsonb_build_object('itemId', x.item, 'name', x.name, 'qty', x.qty, 'unitPrice', x.price, 'amount', x.amount)
                                           order by x.item is not null, x.name, x.item), '[]')
                   from (
                     -- On the unpaid bill already (time and leftover fees are measured again when it is paid).
                     select l.order_item_id as item, coalesce(i.name, l.description) as name, l.qty, l.unit_price as price, l.amount
                       from public.bills b join public.bill_lines l on l.bill_id = b.id
                       left join public.order_items i on i.id = l.order_item_id
                      where b.session_id = s.id and b.status = 'open' and l.kind in ('item', 'buffet')
                        and (i.id is null or i.status <> 'voided')
                     union all
                     select u.order_item_id, u.name, u.remaining, u.unit_price, round(u.remaining * u.unit_price, 2)
                       from app.unbilled_items(s.id) u where u.remaining > 0
                     union all
                     -- Per-head charges the bill will get, as prepare_session_bill adds them.
                     select null, bp.name || v.who, v.q, v.p, round(v.q * v.p, 2)
                       from public.buffet_packages bp
                       cross join lateral app.buffet_head_prices(bp.id, s.branch_id, s.opened_at) h
                       cross join lateral (values (' (ผู้ใหญ่)', s.guests_adult::numeric, h.adult), (' (เด็ก)', s.guests_child::numeric, h.child)) v(who, q, p)
                      where bp.id = s.buffet_package_id and v.q > 0
                        and not exists (select 1 from public.bill_lines l join public.bills b on b.id = l.bill_id
                                         where b.session_id = s.id and b.status <> 'voided' and l.kind = 'buffet')
                   ) x)
             ) order by length(s.label), s.label)
        from public.table_sessions s where s.branch_id = br.id and s.status <> 'closed'), '[]'));
end $$;

-- Cash already taken offline for this party and waiting for a manager, so checkout can warn against asking twice.
create function public.session_offline_cash(p_session uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('amount', sum(o.amount), 'takenAt', min(o.taken_at))
    from public.offline_payments o
   where o.session_ref = p_session and o.status = 'needs_review' and app.can_at(o.tenant_id, o.branch_id, 'bill.settle')
  having count(*) > 0
$$;

create function app.offline_payment_result(op public.offline_payments) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', op.id, 'status', op.status, 'reasons', to_jsonb(op.reasons), 'billId', op.bill_id,
                            'amount', op.amount, 'serverTotal', op.server_total)
$$;

-- Turn cash taken offline into the normal bill and payment, or keep it for a manager. The same id always
-- gives the first answer. p_payment: id, branchId, sessionId, label, drawerId, amount, tendered, takenBy,
-- takenAt, sentAt, deviceId, lines [{itemId, name, qty, unitPrice}] (baht).
create function public.sync_offline_payment(p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id       uuid := (p_payment ->> 'id')::uuid;
  v_session  uuid := (p_payment ->> 'sessionId')::uuid;
  v_amount   numeric := (p_payment ->> 'amount')::numeric;
  v_tendered numeric := (p_payment ->> 'tendered')::numeric;
  v_client   timestamptz := (p_payment ->> 'takenAt')::timestamptz;
  v_sent     timestamptz := coalesce((p_payment ->> 'sentAt')::timestamptz, v_client);
  v_by       uuid := (p_payment ->> 'takenBy')::uuid;
  v_taken    timestamptz;
  v_lines    jsonb;
  v_reasons  text[] := '{}';
  v_problem  text;
  v_bill     uuid;
  v_total    numeric;
  v_state    text;
  br         public.branches;
  d          public.cash_drawer_sessions;
  s          public.table_sessions;
  op         public.offline_payments;
begin
  select * into br from public.branches where id = (p_payment ->> 'branchId')::uuid;
  if not found or not app.can_at(br.tenant_id, br.id, 'bill.settle') then
    raise exception 'not allowed to take payments at this branch' using errcode = '42501';
  end if;
  if v_id is null or v_session is null or v_client is null or v_amount is null or v_tendered is null
     or v_amount <= 0 or v_amount > 1000000 or v_amount <> round(v_amount, 2)
     or v_tendered < v_amount or v_tendered > 10000000 or v_tendered <> round(v_tendered, 2)
     or jsonb_typeof(p_payment -> 'lines') is distinct from 'array' or jsonb_array_length(p_payment -> 'lines') > 500 then
    raise exception 'offline payment is not valid' using errcode = '22023';
  end if;

  -- One at a time per id: a resend waits, then reads the first answer.
  perform pg_advisory_xact_lock(hashtextextended('offline_payment:' || v_id, 0));
  select * into op from public.offline_payments where id = v_id;
  if found then
    if op.branch_id <> br.id then
      raise exception 'payment id already used' using errcode = '23505';
    end if;
    return app.offline_payment_result(op);
  end if;
  if exists (select 1 from public.payments where id = v_id) then
    raise exception 'payment id already used' using errcode = '23505';
  end if;

  -- Who took it is what the device says, if they work here; who sent it is always recorded too.
  if v_by is null or not exists (select 1 from public.role_assignments ra
                                  where ra.user_id = v_by and ra.tenant_id = br.tenant_id and (ra.branch_id is null or ra.branch_id = br.id)) then
    v_by := auth.uid();
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('itemId', x."itemId", 'name', left(coalesce(x.name, ''), 200), 'qty', x.qty, 'unitPrice', x."unitPrice")), '[]')
    into v_lines
    from jsonb_to_recordset(p_payment -> 'lines') as x("itemId" uuid, name text, qty numeric(10,3), "unitPrice" numeric(12,2))
   where x.qty > 0 and x."unitPrice" >= 0;

  -- The drawer the cash went into must still be open. (Locked, so a count in progress is waited for.)
  select * into d from public.cash_drawer_sessions
   where id = (p_payment ->> 'drawerId')::uuid and branch_id = br.id for share;
  if d.id is null or d.closed_at is not null then
    v_reasons := v_reasons || 'drawer_closed'::text;
  end if;
  -- How long ago, by the device's own clock, so a wrong clock does not matter; never before the drawer opened.
  v_taken := now() - greatest(v_sent - v_client, interval '0');
  v_taken := least(greatest(v_taken, coalesce(d.opened_at, now() - interval '7 days')), now());
  if exists (select 1 from public.day_closes where branch_id = br.id and closed_at >= v_taken) then
    v_reasons := v_reasons || 'day_closed'::text;
  end if;

  select * into s from public.table_sessions where id = v_session and branch_id = br.id for update;
  if s.id is null then
    v_reasons := v_reasons || 'table_missing'::text;
  elsif s.status = 'closed' then
    v_reasons := v_reasons || case when exists (select 1 from public.bills where session_id = s.id and status = 'paid')
                                   then 'already_paid' else 'table_closed' end::text;
  elsif exists (select 1 from public.bills b where b.session_id = s.id and b.status <> 'voided'
                   and (b.status = 'paid' or exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'rejected'))) then
    v_reasons := v_reasons || 'partly_paid'::text;
  elsif (select count(*) from public.bills where session_id = s.id and status = 'open') > 1 then
    v_reasons := v_reasons || 'split_bills'::text;
  else
    -- Everything in this block is undone unless the bill ends up paid; the variables keep what was found.
    begin
      v_bill := public.prepare_session_bill(s.id);
      select total into v_total from public.bills where id = v_bill;
      if exists (select 1 from jsonb_to_recordset(v_lines) as x("itemId" uuid)
                  where x."itemId" is not null and not exists (select 1 from public.order_items i where i.id = x."itemId" and i.tenant_id = br.tenant_id)) then
        v_reasons := v_reasons || 'order_refused'::text;
      elsif exists (
        select 1
          from (select x."itemId" as item, sum(x.qty) as qty from jsonb_to_recordset(v_lines) as x("itemId" uuid, qty numeric)
                 where x."itemId" is not null group by 1) c
          full join (select l.order_item_id as item, sum(l.qty) as qty from public.bill_lines l
                      where l.bill_id = v_bill and l.order_item_id is not null group by 1) b on b.item = c.item
         where c.qty is distinct from b.qty) then
        v_reasons := v_reasons || 'table_changed'::text;
      end if;
      if v_total <> v_amount then
        v_reasons := v_reasons || 'total_differs'::text;
      end if;
      if cardinality(v_reasons) > 0 then
        raise exception 'review' using errcode = 'RV001';
      end if;
      v_state := public.record_payment(v_id, v_bill, 'cash', v_amount, 'offline') ->> 'billStatus';
      if v_state <> 'paid' then
        v_reasons := v_reasons || 'refused'::text;
        raise exception 'review' using errcode = 'RV001';
      end if;
      if v_by <> auth.uid() then
        update public.payments set received_by = v_by where id = v_id;
      end if;
    exception
      when sqlstate 'RV001' then
        v_bill := null;
      when deadlock_detected or serialization_failure or lock_not_available then
        raise; -- worth trying again as it is
      when others then
        v_bill := null;
        v_reasons := v_reasons || 'refused'::text;
        v_problem := case when sqlstate = 'P0001' or sqlstate like 'PT%' then left(sqlerrm, 500) end;
    end;
  end if;

  insert into public.offline_payments (id, tenant_id, branch_id, session_ref, label, drawer_id, status, reasons, problem, amount, tendered,
                                       server_total, lines, taken_by, taken_at, client_taken_at, synced_by, device_id, bill_id)
  values (v_id, br.tenant_id, br.id, v_session, left(coalesce(s.label, p_payment ->> 'label', ''), 80), d.id,
          case when cardinality(v_reasons) > 0 then 'needs_review' else 'settled' end, v_reasons, v_problem, v_amount, v_tendered,
          v_total, v_lines, v_by, v_taken, v_client, auth.uid(), left(p_payment ->> 'deviceId', 64), v_bill)
  returning * into op;

  if op.status = 'needs_review' then
    insert into public.notifications (tenant_id, user_id, kind, title, body, link)
    select distinct op.tenant_id, ra.user_id, 'offline_payment', 'เงินสดออฟไลน์รอตรวจ',
           format('%s · %s · ฿%s', br.name, op.label, to_char(op.amount, 'FM999,999,990.00')),
           format('/t/%s/b/%s/day-close', op.tenant_id, op.branch_id)
      from public.role_assignments ra
      join public.role_permissions rp on rp.role_key = ra.role_key and rp.permission_key = 'dayclose.perform'
     where ra.tenant_id = op.tenant_id and (ra.branch_id is null or ra.branch_id = op.branch_id)
       and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now());
  end if;
  return app.offline_payment_result(op);
end $$;

-- The branch's offline cash for its managers: everything waiting, and the last week's.
create function public.branch_offline_payments(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_dayclose_read(p_branch);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', o.id, 'label', o.label, 'status', o.status, 'reasons', to_jsonb(o.reasons), 'problem', o.problem,
             'amount', o.amount, 'serverTotal', o.server_total, 'lines', o.lines,
             'takenAt', o.taken_at, 'syncedAt', o.synced_at,
             'takenBy', coalesce((select display_name from public.profiles where user_id = o.taken_by), ''),
             'syncedBy', case when o.synced_by <> o.taken_by then coalesce((select display_name from public.profiles where user_id = o.synced_by), '') end,
             'resolvedBy', (select display_name from public.profiles where user_id = o.resolved_by),
             'resolvedAt', o.resolved_at, 'note', o.resolution_note, 'sessionId', o.session_ref,
             -- An open table, or an order that never arrived, can still become a sale.
             'canAccept', o.status = 'needs_review' and not exists (
                select 1 from public.table_sessions s where s.id = o.session_ref and (s.status = 'closed' or s.branch_id <> o.branch_id)))
             order by o.status = 'needs_review' desc, o.synced_at desc)
      from (select * from public.offline_payments
             where branch_id = p_branch and tenant_id = v_tenant
               and (status = 'needs_review' or synced_at > now() - interval '7 days')
             order by status = 'needs_review' desc, synced_at desc limit 200) o), '[]');
end $$;

-- A manager settles a waiting one.
--   accept:  it becomes a sale now. Items the server refused go on the bill as the device sold them. When the
--            bill is higher than the cash, p_shortfall says whether the rest stays owed at the table or is let
--            go as a discount. More cash than the bill is recorded as money in.
--   handled: no sale (paid twice, given back to the customer, ...), with the reason.
create function public.resolve_offline_payment(p_id uuid, p_action text, p_note text default null, p_shortfall text default 'owed')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  op      public.offline_payments;
  b       public.bills;
  pol     record;
  v_note  text := nullif(trim(left(coalesce(p_note, ''), 300)), '');
  v_final text := case p_action when 'accept' then 'accepted' when 'handled' then 'handled' end;
  v_bill  uuid;
  v_paid  numeric;
  lo      bigint;
  hi      bigint;
  mid     bigint;
  cur     public.cash_drawer_sessions;
begin
  select * into op from public.offline_payments where id = p_id for update;
  if not found or not app.can_at(op.tenant_id, op.branch_id, 'dayclose.perform') then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  if v_final is null or p_shortfall is null or p_shortfall not in ('owed', 'discount') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if op.status = v_final then return app.offline_payment_result(op); end if; -- a retried request
  if op.status <> 'needs_review' then
    raise exception 'รายการนี้มีคนจัดการไปแล้ว' using errcode = 'PT409';
  end if;

  if p_action = 'handled' then
    if v_note is null then
      raise exception 'ระบุว่าจัดการเงินก้อนนี้อย่างไร' using errcode = 'P0001';
    end if;
    update public.offline_payments set status = 'handled', resolved_by = auth.uid(), resolved_at = now(), resolution_note = v_note
     where id = op.id returning * into op;
    return app.offline_payment_result(op);
  end if;

  if not app.can_at(op.tenant_id, op.branch_id, 'bill.settle') then
    raise exception 'ไม่มีสิทธิ์รับชำระเงินที่สาขานี้' using errcode = 'PT403';
  end if;
  if exists (select 1 from jsonb_to_recordset(op.lines) as x("itemId" uuid)
               join public.order_items i on i.id = x."itemId" join public.orders o on o.id = i.order_id
              where o.session_id is distinct from op.session_ref) then
    raise exception 'บางรายการย้ายไปโต๊ะอื่นแล้ว รับเงินที่โต๊ะนั้น แล้วกลับมากด “จัดการแล้ว”' using errcode = 'P0001';
  end if;
  -- A counter order the server refused has no party yet.
  insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, opened_by)
  select op.session_ref, op.tenant_id, op.branch_id, coalesce(nullif(op.label, ''), 'ออฟไลน์'), 1, op.taken_by
   where not exists (select 1 from public.table_sessions where id = op.session_ref);
  if exists (select 1 from public.bills x where x.session_id = op.session_ref and x.status <> 'voided'
                and (x.status = 'paid' or exists (select 1 from public.payments p where p.bill_id = x.id and p.status <> 'rejected')))
     or (select count(*) from public.bills where session_id = op.session_ref and status = 'open') > 1 then
    raise exception 'โต๊ะนี้แยกบิลหรือชำระบางส่วนแล้ว รับเงินที่หน้าเช็กบิล แล้วกลับมากด “จัดการแล้ว”' using errcode = 'P0001';
  end if;

  v_bill := public.prepare_session_bill(op.session_ref); -- refuses a closed table
  insert into public.bill_lines (tenant_id, bill_id, description, qty, unit_price, amount, kind)
  select op.tenant_id, v_bill, x.name || ' (ออฟไลน์)', x.qty, x."unitPrice", round(x.qty * x."unitPrice", 2), 'item'
    from jsonb_to_recordset(op.lines) as x("itemId" uuid, name text, qty numeric, "unitPrice" numeric)
   where x."itemId" is not null and not exists (select 1 from public.order_items i where i.id = x."itemId");
  perform app.recalc_bill(v_bill);
  select * into b from public.bills where id = v_bill;
  if b.total <= 0 then
    raise exception 'โต๊ะนี้ไม่มียอดให้รับแล้ว กด “จัดการแล้ว” และระบุว่าเงินอยู่ที่ไหน' using errcode = 'P0001';
  end if;

  if b.total > op.amount and p_shortfall = 'discount' then
    -- The smallest discount that brings the bill down to the cash taken.
    select * into pol from app.bill_policy(op.branch_id);
    lo := b.discount * 100;
    hi := b.subtotal * 100;
    while lo < hi loop
      mid := (lo + hi) / 2;
      if (select t.total from app.compute_totals(b.subtotal, mid / 100.0, pol.vat_mode, pol.vat_rate, pol.service_rate) t) <= op.amount
      then hi := mid; else lo := mid + 1; end if;
    end loop;
    perform public.set_bill_discount(v_bill, round(lo / 100.0, 2) - b.points_discount - b.promotion_discount,
                                     coalesce(v_note, 'ส่วนต่างเงินสดออฟไลน์'));
    select * into b from public.bills where id = v_bill;
  end if;

  v_paid := least(b.total, op.amount);
  perform public.record_payment(op.id, v_bill, 'cash', v_paid, 'offline');
  update public.payments set received_by = op.taken_by where id = op.id and received_by is distinct from op.taken_by;

  -- The payment counts as cash of the drawer open now. If the cash was taken before that drawer opened it is
  -- not in there (an earlier count had it), so take it out again; if it is, add what was more than the bill.
  select * into cur from public.cash_drawer_sessions where branch_id = op.branch_id and closed_at is null for update;
  if cur.id is not null and op.taken_at < cur.opened_at then
    perform public.record_cash_movement(gen_random_uuid(), op.branch_id, 'pay_out', v_paid, 'เงินสดออฟไลน์ ' || op.label || ' นับไปแล้วในรอบก่อน');
  elsif cur.id is not null and op.amount > v_paid then
    perform public.record_cash_movement(gen_random_uuid(), op.branch_id, 'pay_in', op.amount - v_paid, 'เงินสดออฟไลน์ ' || op.label || ' เกินยอดบิล');
  end if;

  update public.offline_payments
     set status = 'accepted', resolved_by = auth.uid(), resolved_at = now(), resolution_note = v_note, bill_id = v_bill, server_total = b.total
   where id = op.id returning * into op;
  return app.offline_payment_result(op);
end $$;

revoke execute on function app.offline_payment_result(public.offline_payments) from public, anon;
revoke execute on function public.offline_cash_snapshot(uuid), public.session_offline_cash(uuid), public.sync_offline_payment(jsonb),
  public.branch_offline_payments(uuid), public.resolve_offline_payment(uuid, text, text, text) from public, anon;
grant execute on function public.offline_cash_snapshot(uuid), public.session_offline_cash(uuid), public.sync_offline_payment(jsonb),
  public.branch_offline_payments(uuid), public.resolve_offline_payment(uuid, text, text, text) to authenticated;
