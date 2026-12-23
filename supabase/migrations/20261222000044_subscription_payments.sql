-- Paying for the system. A shop pays its plan a month at a time (PromptPay, or a card that may
-- be charged again each month). The payment provider is called by the server; these functions
-- decide the price, who may pay, and what a settled payment changes. A shop whose trial ended
-- unpaid, or whose paid month ended more than 7 days ago, sees everything but can't start a new bill.

alter table public.tenants add column paid_until timestamptz;
comment on column public.tenants.paid_until is 'End of the month last paid for; null for shops that never paid through the system.';

create table public.subscription_payments (
  id           uuid primary key default gen_random_uuid(),   -- also the provider's one-time reference
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  plan_key     text not null references public.plans (key),
  amount       numeric(12, 2) not null check (amount > 0),
  method       text not null check (method in ('promptpay', 'card')),
  automatic    boolean not null default false,
  status       text not null default 'pending' check (status in ('pending', 'successful', 'failed', 'expired')),
  charge_id    text unique check (charge_id ~ '^chrg_[a-z0-9_]{5,60}$'),
  failure_code text check (length(failure_code) <= 60),
  period_start timestamptz,
  period_end   timestamptz,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  settled_at   timestamptz,
  check ((status = 'successful') = (period_end is not null))
);
create index subscription_payments_tenant on public.subscription_payments (tenant_id, created_at desc);
create index subscription_payments_plan on public.subscription_payments (plan_key);
create index subscription_payments_creator on public.subscription_payments (created_by);

create table public.subscription_cards (
  tenant_id   uuid primary key references public.tenants (id) on delete cascade,
  customer_id text not null check (customer_id ~ '^cust_[a-z0-9_]{5,60}$'),
  brand       text not null check (length(brand) <= 30),
  last_digits text not null check (last_digits ~ '^\d{4}$'),
  auto_renew  boolean not null default true,
  updated_at  timestamptz not null default now()
);

alter table public.subscription_payments enable row level security;
alter table public.subscription_cards    enable row level security;
create policy "owner reads payments" on public.subscription_payments for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')) or (select app.is_platform_admin()));
create policy "owner reads card" on public.subscription_cards for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')));
revoke all on public.subscription_payments, public.subscription_cards from anon, authenticated;
grant select on public.subscription_payments to authenticated;
-- The provider's customer id stays on the server.
grant select (tenant_id, brand, last_digits, auto_renew, updated_at) on public.subscription_cards to authenticated;
grant select on public.subscription_payments, public.subscription_cards to service_role;

create trigger audit after insert or update or delete on public.subscription_payments
  for each row execute function app.audit();

-- -----------------------------------------------------------------------------
-- Unpaid: look, but no new bills
-- -----------------------------------------------------------------------------
-- Days a shop keeps working after its paid month ends (cards expire often). Mirrored in
-- packages/platform/src/billing.
create or replace function app.payment_grace() returns interval
language sql immutable set search_path = '' as $$ select interval '7 days' $$;

-- Only trials that signed up themselves have an end date, and only shops that paid through the
-- system have paid_until: shops the team set up never lock here.
create or replace function app.payment_overdue(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenants
                  where id = p_tenant
                    and (status = 'trial' and paid_until is null and trial_ends_at <= now()
                      or status = 'active' and paid_until + app.payment_grace() <= now()))
$$;

-- Every bill belongs to a party (a table, or the counter), so refusing new parties is the one
-- place that covers POS, floor and bookings. Parties already open can order, pay and close.
create or replace function app.refuse_when_overdue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Signed-in people only: the importer brings in history whatever the plan.
  if auth.uid() is not null and app.payment_overdue(new.tenant_id) then
    raise exception 'ร้านครบกำหนดชำระค่าแพ็กเกจแล้ว ดูข้อมูลได้ แต่เปิดบิลใหม่ไม่ได้จนกว่าเจ้าของร้านจะชำระ' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger refuse_when_overdue before insert on public.table_sessions
  for each row execute function app.refuse_when_overdue();

-- -----------------------------------------------------------------------------
-- Paying
-- -----------------------------------------------------------------------------
-- Start a payment for one month. The price is the plan's, never the caller's.
create or replace function public.start_subscription_payment(p_tenant uuid, p_plan text, p_method text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t   public.tenants;
  p   public.plans;
  pay public.subscription_payments;
begin
  select * into t from public.tenants
   where id = p_tenant and id in (select app.my_brand_tenant_ids('tenant.update')) for update;
  if not found then raise exception 'ไม่พบร้าน' using errcode = 'PT404'; end if;
  if t.status not in ('trial', 'active') then
    raise exception 'ร้านนี้ถูกระงับ ติดต่อทีมงาน' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('promptpay', 'card') then
    raise exception 'เลือกวิธีชำระ' using errcode = 'P0001';
  end if;
  select * into p from public.plans where key = p_plan and monthly_price > 0;
  if not found then raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001'; end if;
  if t.status = 'active' and t.plan_key <> p.key then
    raise exception 'เปลี่ยนแพ็กเกจระหว่างใช้งาน ติดต่อทีมงาน' using errcode = 'P0001';
  end if;
  if (select count(*) from public.branches where tenant_id = t.id and active) > coalesce(t.branch_quota_override, p.branch_quota) then
    raise exception 'ร้านมีสาขามากกว่าที่แพ็กเกจนี้รองรับ' using errcode = 'P0001';
  end if;
  if (select count(*) from public.subscription_payments
       where tenant_id = t.id and not automatic and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'ลองชำระหลายครั้งเกินไป รอสักครู่แล้วลองใหม่' using errcode = 'P0001';
  end if;
  insert into public.subscription_payments (tenant_id, plan_key, amount, method, created_by)
  values (t.id, p.key, p.monthly_price, p_method, auth.uid()) returning * into pay;
  return jsonb_build_object('id', pay.id, 'tenantId', t.id, 'amount', pay.amount, 'planName', p.name);
end $$;

-- Server only: remember the provider's charge for a payment.
create or replace function public.attach_subscription_charge(p_payment uuid, p_charge text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.subscription_payments set charge_id = p_charge
   where id = p_payment and (charge_id is null or charge_id = p_charge);
  if not found then raise exception 'payment already has another charge' using errcode = '23505'; end if;
end $$;

-- Server only: the provider's final word on a charge, after the server read it back from the
-- provider. Safe to repeat. A paid month starts when the trial or the last paid month ends
-- (also when paid during the grace days), or now if the shop had already locked.
create or replace function public.settle_subscription_payment(
  p_payment uuid, p_charge text, p_status text, p_amount numeric, p_failure text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  pay     public.subscription_payments;
  t       public.tenants;
  v_start timestamptz;
begin
  if p_status is null or p_status not in ('successful', 'failed', 'expired') then
    raise exception 'unknown payment status' using errcode = '22023';
  end if;
  select * into t from public.tenants
   where id = (select tenant_id from public.subscription_payments where id = p_payment) for update;
  select * into pay from public.subscription_payments where id = p_payment for update;
  if not found then raise exception 'payment not found' using errcode = 'PT404'; end if;
  if pay.status <> 'pending' then return pay.status; end if;
  if pay.charge_id is distinct from p_charge then
    raise exception 'charge does not belong to this payment' using errcode = '22023';
  end if;

  if p_status <> 'successful' then
    update public.subscription_payments set status = p_status, failure_code = left(p_failure, 60), settled_at = now() where id = pay.id;
    if pay.automatic then
      perform app.notify_owners(t.id, 'subscription_failed', 'ตัดบัตรค่าแพ็กเกจไม่สำเร็จ',
        'ระบบจะลองใหม่วันถัดไป หรือชำระเองได้ที่หน้าแพ็กเกจ', '/t/' || t.id || '/plan');
    end if;
    return p_status;
  end if;

  if p_charge is null or p_amount is distinct from pay.amount then
    raise exception 'paid amount does not match' using errcode = '22023';
  end if;
  v_start := case when t.paid_until + app.payment_grace() > now() then t.paid_until
                  else greatest(now(), coalesce(t.trial_ends_at, now())) end;
  update public.subscription_payments
     set status = 'successful', settled_at = now(), period_start = v_start, period_end = v_start + interval '1 month'
   where id = pay.id;
  update public.tenants
     set paid_until = v_start + interval '1 month', plan_key = pay.plan_key,
         status = case when status = 'trial' then 'active'::public.tenant_status else status end
   where id = t.id;
  perform app.notify_owners(t.id, 'subscription_paid', 'ชำระค่าแพ็กเกจแล้ว',
    'ใช้งานได้ถึง ' || to_char((v_start + interval '1 month') at time zone 'Asia/Bangkok', 'DD/MM/YYYY'), '/t/' || t.id || '/plan');
  return 'successful';
end $$;

-- Server only: the card to charge each month (kept by the provider; we hold its reference).
create or replace function public.save_subscription_card(p_tenant uuid, p_customer text, p_brand text, p_last text) returns void
language sql security definer set search_path = '' as $$
  insert into public.subscription_cards (tenant_id, customer_id, brand, last_digits)
  values (p_tenant, p_customer, left(p_brand, 30), p_last)
  on conflict (tenant_id) do update
    set customer_id = excluded.customer_id, brand = excluded.brand, last_digits = excluded.last_digits, auto_renew = true, updated_at = now()
$$;

create or replace function public.set_auto_renew(p_tenant uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.subscription_cards set auto_renew = coalesce(p_on, false), updated_at = now()
   where tenant_id = p_tenant and tenant_id in (select app.my_brand_tenant_ids('tenant.update'));
  if not found then raise exception 'ยังไม่มีบัตรที่บันทึกไว้' using errcode = 'PT404'; end if;
end $$;

-- Server only, daily: a payment for each shop whose month ends within a day and whose card may
-- be charged. One try a day, four at most, and never while an earlier try is undecided, so an
-- unanswered charge can't become two.
create or replace function public.due_subscription_renewals(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  due jsonb;
begin
  with shops as (
    select t.id, t.plan_key, pl.monthly_price, pl.name, c.customer_id
      from public.tenants t
      join public.subscription_cards c on c.tenant_id = t.id and c.auto_renew
      join public.plans pl on pl.key = t.plan_key and pl.monthly_price > 0
     where t.status = 'active' and t.paid_until < now() + interval '1 day'
       and not exists (select 1 from public.subscription_payments p
                        where p.tenant_id = t.id and (p.status = 'pending' and p.method = 'card'
                           or p.automatic and p.created_at > now() - interval '20 hours'))
       and (select count(*) from public.subscription_payments p
             where p.tenant_id = t.id and p.automatic and p.status <> 'successful'
               and p.created_at > t.paid_until - interval '2 days') < 4
     order by t.paid_until limit least(greatest(coalesce(p_limit, 50), 1), 200)
       for update of t skip locked),
  made as (
    insert into public.subscription_payments (tenant_id, plan_key, amount, method, automatic)
    select id, plan_key, monthly_price, 'card', true from shops returning id, tenant_id, amount)
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tenantId', m.tenant_id, 'amount', m.amount,
                                               'planName', s.name, 'customerId', s.customer_id)), '[]'::jsonb)
    into due from made m join shops s on s.id = m.tenant_id;
  return due;
end $$;

revoke execute on function app.payment_grace(), app.payment_overdue(uuid), app.refuse_when_overdue(),
  public.start_subscription_payment(uuid, text, text), public.attach_subscription_charge(uuid, text),
  public.settle_subscription_payment(uuid, text, text, numeric, text), public.save_subscription_card(uuid, text, text, text),
  public.set_auto_renew(uuid, boolean), public.due_subscription_renewals(int) from public, anon, authenticated;
grant execute on function public.start_subscription_payment(uuid, text, text), public.set_auto_renew(uuid, boolean) to authenticated;
grant execute on function public.attach_subscription_charge(uuid, text), public.settle_subscription_payment(uuid, text, text, numeric, text),
  public.save_subscription_card(uuid, text, text, text), public.due_subscription_renewals(int) to service_role;
