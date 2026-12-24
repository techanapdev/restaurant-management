-- =============================================================================
-- Three things shops ask for:
--  1. Money by PromptPay or transfer is taken in one step once staff see it arrive, and one slip's
--     reference cannot pay two bills.
--  2. What each dish earns after its recipe's cost, and every order line for a spreadsheet.
--  3. Managers hear about a person's unusually many cancelled dishes or discounts in a day, and a
--     drawer that does not add up.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Taking money that has arrived
-- ---------------------------------------------------------------------------

/** How a slip's reference is compared: without spaces and dashes, capitals only. */
create function app.slip_key(p_reference text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p_reference, ''), '[\s-]', '', 'g')), '')
$$;
create index payments_slip on public.payments (tenant_id, app.slip_key(reference))
  where method in ('promptpay', 'transfer') and reference is not null;

drop function public.record_payment(uuid, uuid, public.payment_method, numeric, text);
/** p_received: the person has seen the money in the shop's account. Without it, PromptPay and transfers wait for confirm_payment. */
create function public.record_payment(
  p_id uuid, p_bill uuid, p_method public.payment_method, p_amount numeric, p_reference text default null, p_received boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  existing  public.payments;
  b         public.bills;
  remaining numeric;
  confirm   boolean;
  v_slip    text := app.slip_key(left(p_reference, 100));
  v_used    timestamptz;
begin
  select * into existing from public.payments where id = p_id;
  if found then
    if existing.bill_id <> p_bill then
      raise exception 'payment id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('paymentId', existing.id, 'status', existing.status,
                              'billStatus', (select status from public.bills where id = p_bill));
  end if;

  b := app.bill_for_update(p_bill, 'bill.settle', false);
  remaining := b.total - (select coalesce(sum(amount), 0) from public.payments where bill_id = b.id and status <> 'rejected');
  if p_amount is null or p_amount <= 0 or p_amount > remaining or p_amount <> round(p_amount, 2) then
    raise exception 'ยอดชำระต้องไม่เกินยอดค้าง (%)', remaining using errcode = 'P0001';
  end if;

  if p_method = 'other' and app.session_delivery_app(b.session_id) is null then
    raise exception 'ใช้ได้เฉพาะออร์เดอร์จากแอปเดลิเวอรี' using errcode = 'P0001';
  end if;
  if p_method in ('promptpay', 'transfer') and v_slip is not null then
    perform pg_advisory_xact_lock(hashtextextended('slip:' || b.tenant_id || ':' || v_slip, 0));
    select p.created_at into v_used
      from public.payments p join public.bills x on x.id = p.bill_id
     where p.tenant_id = b.tenant_id and p.method in ('promptpay', 'transfer') and p.reference is not null
       and app.slip_key(p.reference) = v_slip and p.status <> 'rejected' and x.status <> 'voided'
     order by p.created_at limit 1;
    if found then
      raise exception 'สลิปเลขนี้ใช้จ่ายบิลอื่นไปแล้วเมื่อ %',
        (select to_char(v_used at time zone timezone, 'DD/MM/YYYY HH24:MI') from public.branches where id = b.branch_id) using errcode = 'P0001';
    end if;
  end if;
  confirm := (p_method in ('cash', 'card', 'other') or coalesce(p_received, false)) and app.can_at(b.tenant_id, b.branch_id, 'payment.confirm');
  insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, reference,
                               received_by, confirmed_by, confirmed_at)
  values (p_id, b.tenant_id, b.branch_id, b.id, p_method, p_amount,
          case when confirm then 'confirmed' else 'pending' end::public.payment_status,
          left(p_reference, 100), auth.uid(),
          case when confirm then auth.uid() end, case when confirm then now() end);

  perform app.settle_bill(b.id);
  return jsonb_build_object('paymentId', p_id, 'status', case when confirm then 'confirmed' else 'pending' end,
                            'billStatus', (select status from public.bills where id = b.id));
end $$;

-- ---------------------------------------------------------------------------
-- 2. What dishes earn, and every order line
-- ---------------------------------------------------------------------------

/** The branch, for someone who reads its reports, with the days asked for as moments. */
create function app.report_days(p_branch uuid, p_from date, p_to date, p_max int, out tenant uuid, out tz text, out since timestamptz, out until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  select b.tenant_id, b.timezone into tenant, tz from public.branches b where b.id = p_branch;
  if tenant is null or not app.can_at(tenant, p_branch, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from >= p_max then
    raise exception 'เลือกช่วงวันที่ไม่เกิน % วัน', p_max using errcode = 'P0001';
  end if;
  since := p_from::timestamp at time zone tz;
  until := (p_to + 1)::timestamp at time zone tz;
end $$;

/**
 * Dishes on bills paid in these days: how many, what they brought in (their share of the bill's discount off, VAT off),
 * and what one costs by today's recipe and the latest ingredient prices. `known` is false while an ingredient has no price.
 * Buffet plates are not here: the package is what was sold.
 */
create function public.menu_profit(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d record;
begin
  select * into d from app.report_days(p_branch, p_from, p_to, 366);
  perform app.assert_feature(d.tenant, 'stock', 'สต็อกและสูตรวัตถุดิบ');
  return coalesce((
    with sold as (
      select i.menu_item_id, max(i.name) as name, sum(l.qty) as qty,
             sum(l.amount * case when b.subtotal > 0 then (b.subtotal - b.discount) / b.subtotal else 0 end
                          * case when b.vat_mode = 'inclusive' and b.total > 0 then 1 - b.vat / b.total else 1 end) as sales
        from public.bills b
        join public.bill_lines l on l.bill_id = b.id and l.kind = 'item'
        join public.order_items i on i.id = l.order_item_id
       where b.branch_id = p_branch and b.status = 'paid' and b.closed_at >= d.since and b.closed_at < d.until
       group by i.menu_item_id, case when i.menu_item_id is null then i.name end
    ), cost as (
      select r.menu_item_id, sum(r.qty * g.unit_cost) as cost, bool_and(g.unit_cost is not null) as known
        from public.recipe_lines r join public.ingredients g on g.id = r.ingredient_id
       where r.tenant_id = d.tenant group by r.menu_item_id
    )
    select jsonb_agg(jsonb_build_object('id', s.menu_item_id, 'name', coalesce(m.name, s.name), 'category', c.name, 'qty', round(s.qty, 2),
                     'sales', round(s.sales, 2), 'unitCost', case when k.known then round(k.cost, 4) end, 'recipe', k.menu_item_id is not null)
                     order by s.sales desc, s.name)
      from sold s
      left join public.menu_items m on m.id = s.menu_item_id
      left join public.menu_categories c on c.id = m.category_id
      left join cost k on k.menu_item_id = s.menu_item_id), '[]');
end $$;

/**
 * Every order line in these days, oldest first, 4,000 at a time as arrays (a busy month must fit in responses):
 * date, time, order, channel, table, dish, options, qty, unit price, buffet, status, cancel reason, taken by, bills, delivery app and its number.
 * `next` is where to go on from, null at the end.
 */
create function public.order_lines(p_branch uuid, p_from date, p_to date, p_after_at timestamptz default null, p_after_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d record;
begin
  select * into d from app.report_days(p_branch, p_from, p_to, 31);
  return (
    with page as (
      select i.* from public.order_items i
       where i.branch_id = p_branch and i.created_at >= d.since and i.created_at < d.until
         and (p_after_at is null or (i.created_at, i.id) > (p_after_at, p_after_id))
       order by i.created_at, i.id limit 4000
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(jsonb_build_array(
          to_char(p.created_at at time zone d.tz, 'YYYY-MM-DD'), to_char(p.created_at at time zone d.tz, 'HH24:MI'),
          upper(right(replace(o.id::text, '-', ''), 8)), o.channel, s.label, p.name,
          (select string_agg(x ->> 'name', ', ') from jsonb_array_elements(p.modifiers) x), p.qty, p.unit_price, p.buffet_included,
          p.status, p.void_reason, f.display_name,
          (select string_agg(distinct upper(right(replace(l.bill_id::text, '-', ''), 8)), ' ')
             from public.bill_lines l join public.bills b on b.id = l.bill_id and b.status = 'paid' where l.order_item_id = p.id),
          o.delivery_app, o.delivery_ref) order by p.created_at, p.id), '[]'),
      'next', case when count(*) = 4000 then (select jsonb_build_object('at', q.created_at, 'id', q.id) from page q order by q.created_at desc, q.id desc limit 1) end)
      from page p
      join public.orders o on o.id = p.order_id
      left join public.table_sessions s on s.id = o.session_id
      left join public.profiles f on f.user_id = o.placed_by);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Worth a look
-- ---------------------------------------------------------------------------

-- Who gave the discount on a bill (points and promotions are not anyone's choice).
alter table public.bills add column discount_by uuid references auth.users (id) on delete set null;
create index bills_discount_by on public.bills (discount_by) where discount_by is not null;

create function app.bill_discount_by() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_now numeric := new.discount - new.points_discount - new.promotion_discount;
  v_was numeric := old.discount - old.points_discount - old.promotion_discount;
begin
  if v_now <= 0 then
    new.discount_by := null;
  elsif v_was <= 0 or new.discount_reason is distinct from old.discount_reason
        or new.discount_preset_id is distinct from old.discount_preset_id and new.discount_preset_id is not null
        or new.discount_preset_id is null and v_now > v_was then
    -- Splitting a bill shares out a discount someone else may have given: the part just made keeps their name.
    new.discount_by := coalesce(
      case when new.opened_at = now() then (select x.discount_by from public.bills x
             where x.session_id = new.session_id and x.id <> new.id and x.discount_by is not null
               and x.discount_reason is not distinct from new.discount_reason limit 1) end, auth.uid());
  end if;
  return new;
end $$;
create trigger bills_discount_by before update of discount on public.bills
  for each row execute function app.bill_discount_by();

create table public.staff_alerts (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  branch_id     uuid not null,
  person        uuid not null references auth.users (id) on delete cascade,
  business_date date not null,
  kind          text not null check (kind in ('voids', 'discounts', 'cash')),
  times         int not null,
  amount        numeric(12, 2) not null, -- cash: counted less expected
  updated_at    timestamptz not null default now(),
  checked_by    uuid references auth.users (id) on delete set null,
  checked_at    timestamptz,
  unique (branch_id, business_date, person, kind),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index staff_alerts_person on public.staff_alerts (person);
create index staff_alerts_checked_by on public.staff_alerts (checked_by) where checked_by is not null;
alter table public.staff_alerts enable row level security;
revoke all on public.staff_alerts from public, anon, authenticated;
grant select on public.staff_alerts to authenticated;
create policy "report readers see alerts" on public.staff_alerts for select to authenticated
  using (branch_id in (select app.my_branch_ids('report.read')));

/** When to tell managers; a branch's own numbers go over these. */
create function app.watch_settings(p_branch uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select '{"enabled": true, "voidCount": 5, "voidAmount": 1000, "discountAmount": 1000, "cashDiff": 100}'::jsonb
         || case when jsonb_typeof(settings -> 'watch') = 'object' then settings -> 'watch' else '{}' end
    from public.branches where id = p_branch
$$;

/** Note it and tell the branch's managers, except the person it is about. Told again only if someone had checked it and it grew. */
create function app.raise_staff_alert(p_tenant uuid, p_branch uuid, p_person uuid, p_kind text, p_times int, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_day  date := app.branch_today(p_branch);
  v_was  public.staff_alerts;
  v_name text;
begin
  select * into v_was from public.staff_alerts
   where branch_id = p_branch and business_date = v_day and person = p_person and kind = p_kind for update;
  insert into public.staff_alerts as a (tenant_id, branch_id, person, business_date, kind, times, amount)
  values (p_tenant, p_branch, p_person, v_day, p_kind, p_times, p_amount)
  on conflict (branch_id, business_date, person, kind) do update
    set times = excluded.times, amount = excluded.amount, updated_at = now(), checked_by = null, checked_at = null;
  if v_was.id is not null and v_was.checked_at is null then return; end if;

  select coalesce(display_name, 'พนักงาน') into v_name from public.profiles where user_id = p_person;
  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  select distinct on (ra.user_id) p_tenant, ra.user_id, 'staff_alert',
         case p_kind when 'voids' then 'ยกเลิกรายการมากกว่าปกติ' when 'discounts' then 'ให้ส่วนลดมากกว่าปกติ' else 'เงินในลิ้นชักไม่ตรง' end,
         format('%s · %s · %s', (select name from public.branches where id = p_branch), coalesce(v_name, 'พนักงาน'),
                case p_kind when 'voids' then format('%s รายการ ฿%s', p_times, to_char(p_amount, 'FM999,999,990.00'))
                            when 'discounts' then format('%s บิล ฿%s', p_times, to_char(p_amount, 'FM999,999,990.00'))
                            else format('%s ฿%s', case when p_amount < 0 then 'ขาด' else 'เกิน' end, to_char(abs(p_amount), 'FM999,999,990.00')) end),
         format('/t/%s/b/%s/day-close', p_tenant, p_branch)
    from public.role_assignments ra
    join public.role_permissions rp on rp.role_key = ra.role_key and rp.permission_key = 'report.read'
   where ra.tenant_id = p_tenant and (ra.branch_id is null or ra.branch_id = p_branch) and ra.user_id <> p_person
     and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now());
end $$;

create function app.watch_voids() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  w       jsonb := app.watch_settings(new.branch_id);
  v_since timestamptz;
  v_times int;
  v_sum   numeric;
begin
  if not (w ->> 'enabled')::boolean then return null; end if;
  select app.branch_today(b.id)::timestamp at time zone b.timezone into v_since from public.branches b where b.id = new.branch_id;
  select count(*), coalesce(sum(qty * unit_price), 0) into v_times, v_sum from public.order_items
   where branch_id = new.branch_id and status = 'voided' and status_at >= v_since and voided_by = new.voided_by;
  if v_times >= (w ->> 'voidCount')::int or v_sum >= (w ->> 'voidAmount')::numeric then
    perform app.raise_staff_alert(new.tenant_id, new.branch_id, new.voided_by, 'voids', v_times, v_sum);
  end if;
  return null;
end $$;
create trigger order_items_watch after update of status on public.order_items
  for each row when (new.status = 'voided' and old.status <> 'voided' and new.voided_by is not null) execute function app.watch_voids();

create function app.watch_discounts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  w       jsonb := app.watch_settings(new.branch_id);
  v_since timestamptz;
  v_times int;
  v_sum   numeric;
begin
  if not (w ->> 'enabled')::boolean then return null; end if;
  select app.branch_today(b.id)::timestamp at time zone b.timezone into v_since from public.branches b where b.id = new.branch_id;
  select count(*), coalesce(sum(discount - points_discount - promotion_discount), 0) into v_times, v_sum from public.bills
   where branch_id = new.branch_id and opened_at >= v_since and status <> 'voided' and discount_by = new.discount_by;
  if v_sum >= (w ->> 'discountAmount')::numeric then
    perform app.raise_staff_alert(new.tenant_id, new.branch_id, new.discount_by, 'discounts', v_times, v_sum);
  end if;
  return null;
end $$;
create trigger bills_watch after update of discount on public.bills
  for each row when (new.discount_by is not null and new.discount - new.points_discount - new.promotion_discount
                                                   > old.discount - old.points_discount - old.promotion_discount)
  execute function app.watch_discounts();

create function app.watch_drawer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  w jsonb := app.watch_settings(new.branch_id);
begin
  if (w ->> 'enabled')::boolean and abs(new.difference) >= (w ->> 'cashDiff')::numeric then
    perform app.raise_staff_alert(new.tenant_id, new.branch_id, new.closed_by, 'cash', 1, new.difference);
  end if;
  return null;
end $$;
create trigger cash_drawer_watch after update of closed_at on public.cash_drawer_sessions
  for each row when (new.closed_at is not null and old.closed_at is null and new.closed_by is not null) execute function app.watch_drawer();

/** The branch's limits and the last 30 days' alerts, unchecked first. */
create function public.branch_watch(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'settings', app.watch_settings(p_branch),
    'canEdit', app.can_at(v_tenant, p_branch, 'branch.settings'),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'date', a.business_date, 'kind', a.kind, 'times', a.times, 'amount', a.amount,
               'person', coalesce(p.display_name, 'พนักงาน'),
               'mine', a.person = auth.uid() and v_tenant not in (select app.my_brand_tenant_ids('report.read')),
               'checkedAt', a.checked_at, 'checkedBy', c.display_name) order by a.checked_at is not null, a.business_date desc, a.updated_at desc)
        from (select * from public.staff_alerts where branch_id = p_branch and business_date > app.branch_today(p_branch) - 30
               order by checked_at is not null, business_date desc, updated_at desc limit 50) a
        left join public.profiles p on p.user_id = a.person
        left join public.profiles c on c.user_id = a.checked_by), '[]'));
end $$;

create function public.set_branch_watch(p_branch uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches := app.branch_for_settings(p_branch);
  s record;
begin
  select * into s from jsonb_to_record(p_settings) x(enabled boolean, "voidCount" int, "voidAmount" numeric, "discountAmount" numeric, "cashDiff" numeric);
  if s.enabled is null or s."voidCount" is null or s."voidCount" not between 1 and 1000
     or s."voidAmount" is null or s."voidAmount" not between 1 and 1000000
     or s."discountAmount" is null or s."discountAmount" not between 1 and 1000000
     or s."cashDiff" is null or s."cashDiff" not between 1 and 1000000 then
    raise exception 'ใส่ตัวเลขให้ครบ ตั้งแต่ 1 ขึ้นไป' using errcode = 'P0001';
  end if;
  update public.branches set settings = coalesce(settings, '{}') || jsonb_build_object('watch', to_jsonb(s)) where id = b.id;
end $$;

/** Someone looked into it. Not the person it is about, unless they run the whole brand. */
create function public.check_staff_alert(p_alert uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.staff_alerts;
begin
  select * into a from public.staff_alerts where id = p_alert for update;
  if not found or not app.can_at(a.tenant_id, a.branch_id, 'report.read') then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  if a.person = auth.uid() and a.tenant_id not in (select app.my_brand_tenant_ids('report.read')) then
    raise exception 'รายการนี้เกี่ยวกับคุณ ให้คนอื่นเป็นคนตรวจ' using errcode = 'PT403';
  end if;
  update public.staff_alerts set checked_by = auth.uid(), checked_at = now() where id = a.id and checked_at is null;
end $$;

revoke execute on function app.slip_key, app.report_days, app.bill_discount_by, app.watch_settings, app.raise_staff_alert,
  app.watch_voids, app.watch_discounts, app.watch_drawer from public, anon, authenticated;
revoke execute on function public.record_payment, public.menu_profit, public.order_lines, public.branch_watch, public.set_branch_watch,
  public.check_staff_alert from public, anon;
grant execute on function public.record_payment, public.menu_profit, public.order_lines, public.branch_watch, public.set_branch_watch,
  public.check_staff_alert to authenticated;
