-- Cancel a paid bill: the money goes back and so does everything the bill used.
--
--  * void_bill(): a manager (order.void) who may also settle bills, with a
--    reason. Same business day only, before that day is closed, and never once
--    a tax invoice was issued (that needs a credit note).
--  * The refund goes back the way it was paid, or all in cash from the drawer.
--    Payments stay as they happened; refunds are derived from the cancelled
--    bill (bill_refunds) and come off the day's totals and the open drawer.
--  * Given back: the coupon or code use, points used and points earned (never
--    below zero), and a referral, unless its reward coupon was already spent.
--  * Items of a cancelled bill can be billed again while the table is open; a
--    table that was already closed stays closed.

alter table public.bills
  add column voided_at     timestamptz,
  add column voided_by     uuid references auth.users (id),
  add column void_reason   text check (length(void_reason) between 1 and 200),
  -- null: each payment goes back the way it came; 'cash': all from the drawer.
  add column refund_method public.payment_method check (refund_method = 'cash'),
  add check (voided_at is null or (status = 'voided' and void_reason is not null));
create index on public.bills (branch_id, voided_at) where voided_at is not null;
create index on public.bills (voided_by) where voided_by is not null;

-- A coupon taken back (its referral was undone) can never be used again.
alter table public.promotion_codes add column revoked_at timestamptz;

-- Money handed back for bills cancelled in [p_from, p_to), by method.
create or replace function app.bill_refunds(p_branch uuid, p_from timestamptz, p_to timestamptz)
returns table (method public.payment_method, amount numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(b.refund_method, p.method), p.amount
    from public.bills b
    join public.payments p on p.bill_id = b.id and p.status = 'confirmed'
   where b.branch_id = p_branch and b.status = 'voided' and b.voided_at >= p_from and b.voided_at < p_to
$$;

-- Why nobody can use a promotion or code right now (null when it is usable).
-- Shared by the counter and the customer's phone.
create or replace function app.promo_closed(p public.promotions, p_branch uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not p.active then 'โปรโมชันนี้ปิดอยู่'
    when now() < p.starts_at then 'โปรโมชันนี้ยังไม่เริ่ม'
    when now() >= p.ends_at then 'โปรโมชันนี้หมดเวลาแล้ว'
    when not p.all_branches and not exists (
      select 1 from public.promotion_branches where promotion_id = p.id and branch_id = p_branch) then 'โปรโมชันนี้ใช้ที่สาขานี้ไม่ได้'
  end
$$;
create or replace function app.promo_used_up(p public.promotions, c public.promotion_codes) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.revoked_at is not null then 'คูปองนี้ถูกยกเลิกแล้ว'
    when c.uses >= c.max_uses then 'โค้ดนี้ถูกใช้ไปแล้ว'
    when p.usage_limit is not null
         and (select count(*) from public.promotion_redemptions where promotion_id = p.id) >= p.usage_limit then 'โปรโมชันนี้ถูกใช้ครบจำนวนแล้ว'
  end
$$;

-- As in 0039, with the shared checks above.
create or replace function app.promo_check(b public.bills, p public.promotions, c public.promotion_codes, p_at_payment boolean)
returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_used  int;
  problem text;
begin
  if not p_at_payment then
    problem := app.promo_closed(p, b.branch_id);
    if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
    if b.subtotal < p.min_subtotal then
      raise exception 'ยอดยังไม่ถึงขั้นต่ำ % บาท', to_char(p.min_subtotal, 'FM999,999,990.00') using errcode = 'P0001';
    end if;
    if not p.combine_with_points and b.points_redeemed > 0 then
      raise exception 'โปรโมชันนี้ใช้ร่วมกับแต้มไม่ได้ เอาแต้มออกก่อน' using errcode = 'P0001';
    end if;
    if not p.combine_with_discount and (b.discount_preset_id is not null or b.discount - b.points_discount - b.promotion_discount > 0) then
      raise exception 'โปรโมชันนี้ใช้ร่วมกับส่วนลดอื่นไม่ได้ เอาส่วนลดออกก่อน' using errcode = 'P0001';
    end if;
  end if;
  if p.members_only and b.customer_id is null then
    raise exception 'โปรโมชันนี้สำหรับสมาชิก เลือกสมาชิกก่อน' using errcode = 'P0001';
  end if;
  if c.customer_id is not null and c.customer_id is distinct from b.customer_id then
    raise exception 'คูปองนี้เป็นของสมาชิกคนอื่น' using errcode = 'P0001';
  end if;
  problem := app.promo_used_up(p, c);
  if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
  if p.per_customer_limit is not null and b.customer_id is not null then
    select count(*) into v_used from public.promotion_redemptions where promotion_id = p.id and customer_id = b.customer_id;
    if v_used >= p.per_customer_limit then
      raise exception 'สมาชิกคนนี้ใช้โปรโมชันนี้ครบ % ครั้งแล้ว', p.per_customer_limit using errcode = 'P0001';
    end if;
  end if;
end $$;

create or replace function public.void_bill(p_bill uuid, p_reason text, p_refund_method public.payment_method default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  b        public.bills;
  v_tz     text;
  v_day    date;
  v_reason text := left(trim(coalesce(p_reason, '')), 200);
  v_points int;
  v_net    int;
  ref      public.referrals;
begin
  select * into b from public.bills where id = p_bill for update;
  if not found or not app.can_at(b.tenant_id, b.branch_id, 'bill.read') then
    raise exception 'ไม่พบบิล' using errcode = 'PT404';
  end if;
  if not (app.can_at(b.tenant_id, b.branch_id, 'order.void') and app.can_at(b.tenant_id, b.branch_id, 'bill.settle')) then
    raise exception 'การยกเลิกบิลที่ชำระแล้วต้องให้ผู้จัดการทำ' using errcode = 'PT403';
  end if;
  if b.status = 'voided' then return; end if; -- a retried request
  if b.status <> 'paid' then
    raise exception 'ยกเลิกได้เฉพาะบิลที่ชำระแล้ว' using errcode = 'P0001';
  end if;
  if v_reason = '' then
    raise exception 'ระบุเหตุผลที่ยกเลิกบิล' using errcode = 'P0001';
  end if;
  if p_refund_method is not null and p_refund_method <> 'cash' then
    raise exception 'คืนเงินได้ทางเดิมหรือเป็นเงินสดเท่านั้น' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.tax_invoices where bill_id = b.id) then
    raise exception 'บิลนี้ออกใบกำกับภาษีแล้ว ต้องออกใบลดหนี้แทนการยกเลิก' using errcode = 'P0001';
  end if;
  -- Wait for a day close in progress (it locks the branch), then look.
  select timezone into v_tz from public.branches where id = b.branch_id for no key update;
  v_day := (b.closed_at at time zone v_tz)::date;
  if v_day <> app.branch_today(b.branch_id) then
    raise exception 'ยกเลิกได้เฉพาะบิลของวันนี้ บิลเก่าให้บันทึกเงินออกจากลิ้นชักแทน' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.day_closes where branch_id = b.branch_id and business_date = v_day) then
    raise exception 'ปิดรอบวันนี้แล้ว ยกเลิกบิลไม่ได้' using errcode = 'P0001';
  end if;

  update public.bills
     set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason, refund_method = p_refund_method
   where id = b.id;

  -- The promotion: same lock order as paying (promotion, code, member).
  if b.promotion_id is not null then
    perform 1 from public.promotions where id = b.promotion_id for update;
    delete from public.promotion_redemptions where bill_id = b.id;
    if found and b.promotion_code_id is not null then
      update public.promotion_codes set uses = uses - 1 where id = b.promotion_code_id and uses > 0;
    end if;
    select * into ref from public.referrals where bill_id = b.id for update;
    if found and not exists (select 1 from public.promotion_codes where id = ref.reward_code_id and uses > 0) then
      -- The friend may be referred again; the reward given for this bill goes.
      update public.promotion_codes set revoked_at = now() where id = ref.reward_code_id;
      delete from public.referrals where id = ref.id;
    end if;
  end if;

  if b.customer_id is not null and (b.points_earned > 0 or b.points_redeemed > 0) then
    select points into v_points from public.customers where id = b.customer_id for update;
    v_net := greatest(b.points_redeemed - b.points_earned, -v_points);
    if v_net <> 0 then
      insert into public.points_ledger (tenant_id, customer_id, bill_id, delta, kind, note, created_by)
      values (b.tenant_id, b.customer_id, b.id, v_net, 'adjust', 'ยกเลิกบิล', auth.uid());
      update public.customers set points = points + v_net where id = b.customer_id;
    end if;
  end if;

  perform app.notify_owners(b.tenant_id, 'bill_voided', 'ยกเลิกบิลที่ชำระแล้ว',
    format('%s · ฿%s · %s', (select name from public.branches where id = b.branch_id), to_char(b.total, 'FM999,999,990.00'), v_reason),
    format('/t/%s/b/%s/day-close', b.tenant_id, b.branch_id));
end $$;

-- Totals and dashboards: cancelled bills' payments no longer count (otherwise as before).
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
  pay as (
    select m.method::text as method,
           coalesce(sum(p.amount), 0) - coalesce((select k.amount from back k where k.method = m.method), 0) as amount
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
$function$;

CREATE OR REPLACE FUNCTION app.drawer_cash(p_drawer uuid, p_until timestamp with time zone DEFAULT now())
 RETURNS TABLE(opening_float numeric, cash_sales numeric, cash_refunds numeric, pay_ins numeric, pay_outs numeric, expected numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with d as (select * from public.cash_drawer_sessions where id = p_drawer),
  parts as (
    select d.opening_float,
           (select coalesce(sum(p.amount), 0) from public.payments p
             where p.branch_id = d.branch_id and p.method = 'cash' and p.status = 'confirmed'
               and p.confirmed_at >= d.opened_at and p.confirmed_at <= coalesce(d.closed_at, p_until)) as cash_sales,
           (select coalesce(sum(r.amount), 0)
              from app.bill_refunds(d.branch_id, d.opened_at, coalesce(d.closed_at, p_until) + interval '1 microsecond') r
             where r.method = 'cash') as cash_refunds,
           (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.drawer_id = d.id and m.kind = 'pay_in') as pay_ins,
           (select coalesce(sum(m.amount), 0) from public.cash_movements m where m.drawer_id = d.id and m.kind = 'pay_out') as pay_outs
      from d
  )
  select opening_float, cash_sales, cash_refunds, pay_ins, pay_outs,
         opening_float + cash_sales - cash_refunds + pay_ins - pay_outs
    from parts
$function$;

CREATE OR REPLACE FUNCTION public.branch_today(p_branch uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with b as (
    select id, timezone, app.day_start(timezone) as since from public.branches where id = p_branch
  )
  select jsonb_build_object(
    'since', b.since,
    'sales', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid' and closed_at >= b.since),
    'sales_same_time_yesterday', (select coalesce(sum(total), 0) from public.bills
               where branch_id = b.id and status = 'paid'
                 and closed_at >= b.since - interval '1 day' and closed_at < now() - interval '1 day'),
    'hourly', (
      select jsonb_agg(jsonb_build_object('hour', h, 'sales', coalesce(s.sales, 0)) order by h)
        from generate_series(0, 23) h
        left join (select extract(hour from closed_at at time zone b.timezone)::int as hour, sum(total) as sales
                     from public.bills
                    where branch_id = b.id and status = 'paid' and closed_at >= b.since
                    group by 1) s on s.hour = h),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select method, sum(amount) as amount from public.payments
               where branch_id = b.id and status = 'confirmed' and created_at >= b.since
                 and not exists (select 1 from public.bills v where v.id = bill_id and v.status = 'voided')
               group by method) t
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
      from public.branches b, params p where b.tenant_id = p_tenant
  ),
  paid as (
    select bl.total, bl.closed_at, br.id as branch_id, br.since, br.prev_since,
           (bl.closed_at at time zone br.timezone)::date as local_day
      from public.bills bl join br on br.id = bl.branch_id
     where bl.status = 'paid' and bl.closed_at >= br.prev_since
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
               'bills_period', (select count(*) from paid where branch_id = br.id and closed_at >= br.since)
             ) order by br.name)
        from br
    ), '[]'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', d.day, 'sales', coalesce(s.sales, 0), 'bills', coalesce(s.bills, 0)
             ) order by d.day)
        from days d
        left join (select local_day, sum(total) as sales, count(*) as bills
                     from paid where closed_at >= since group by local_day) s on s.local_day = d.day
    ), '[]'),
    'previous_sales', (select coalesce(sum(total), 0) from paid where closed_at < since),
    'payment_mix', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc)
        from (select pm.method, sum(pm.amount) as amount
                from public.payments pm join br on br.id = pm.branch_id
               where pm.status = 'confirmed' and pm.created_at >= br.since
                 and not exists (select 1 from public.bills v where v.id = pm.bill_id and v.status = 'voided')
               group by pm.method) t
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

-- Today's paid and cancelled bills, newest first: where a manager finds a bill
-- again after its table has closed.
create or replace function public.branch_day_bills(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  br public.branches;
begin
  select * into br from public.branches where id = p_branch;
  if not found or not app.can_at(br.tenant_id, br.id, 'bill.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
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
             where branch_id = br.id and status in ('paid', 'voided') and closed_at >= app.day_start(br.timezone)
             order by closed_at desc limit 500) x
      left join public.table_sessions s on s.id = x.session_id), '[]'::jsonb);
end $$;

revoke execute on function app.bill_refunds, app.promo_closed, app.promo_used_up, app.promo_check from public, anon, authenticated;
revoke execute on function public.void_bill, public.branch_day_bills from public, anon;
grant execute on function public.void_bill, public.branch_day_bills to authenticated;
