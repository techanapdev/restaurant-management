-- A partner's own view of the shops it looks after, and when each shop next pays it.
--
-- Shops with managed_by = 'partner' pay their partner outside this system, so the partner writes down
-- the fee and the next due date here. It is a reminder for the partner's team: it never charges,
-- locks or shows anything to the shop, and nobody else reads it.

create table public.partner_billing (
  tenant_id    uuid primary key references public.tenants (id) on delete cascade,
  partner_id   uuid not null references public.partners (id) on delete cascade,
  cycle        text not null check (cycle in ('monthly', 'yearly')),
  fee          numeric(12,2) not null check (fee > 0 and fee <= 10000000),
  due_on       date not null,
  -- The day of the month they agreed on: a bill due on the 31st goes 28 Feb, then 31 Mar again.
  due_day      int not null check (due_day between 1 and 31),
  last_paid_at timestamptz,
  updated_by   uuid references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);
create index partner_billing_partner on public.partner_billing (partner_id);
create index partner_billing_updated_by on public.partner_billing (updated_by) where updated_by is not null;
alter table public.partner_billing enable row level security;
revoke all on public.partner_billing from public, anon, authenticated;
grant select on public.partner_billing to authenticated;
create policy "the partner's team reads" on public.partner_billing for select to authenticated
  using (partner_id in (select app.my_partner_ids()));

/** The partner of a shop I look after; refused for anyone else, and once we have taken the shop over. */
create or replace function app.my_partner_of(p_tenant uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  select t.sold_by_partner_id into v from public.tenants t
   where t.id = p_tenant and t.managed_by = 'partner' and t.sold_by_partner_id in (select app.my_partner_ids());
  if v is null then
    raise exception 'ไม่พบร้านนี้ในร้านที่คุณดูแล' using errcode = 'PT404';
  end if;
  return v;
end $$;
revoke execute on function app.my_partner_of(uuid) from public, anon, authenticated;

create or replace function public.set_partner_billing(p_tenant uuid, p_cycle text, p_fee numeric, p_due date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_partner uuid := app.my_partner_of(p_tenant);
begin
  if p_due is null or p_due not between current_date - 366 and current_date + 800 then
    raise exception 'วันครบกำหนดไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  insert into public.partner_billing as b (tenant_id, partner_id, cycle, fee, due_on, due_day, updated_by)
  values (p_tenant, v_partner, p_cycle, p_fee, p_due, extract(day from p_due)::int, auth.uid())
  on conflict (tenant_id) do update
    set partner_id = excluded.partner_id, cycle = excluded.cycle, fee = excluded.fee, due_on = excluded.due_on,
        -- Saving another field on 28 Feb must not turn "the 31st" into "the 28th".
        due_day = case when b.due_on = excluded.due_on then b.due_day else excluded.due_day end,
        updated_by = excluded.updated_by, updated_at = now();
end $$;

/** The shop paid for the round due on p_due: move to the next. Pressing twice, or two people at once, moves it once. */
create or replace function public.partner_payment_received(p_tenant uuid, p_due date) returns date
language plpgsql security definer set search_path = '' as $$
declare
  b      public.partner_billing;
  v_next date;
begin
  perform app.my_partner_of(p_tenant);
  select * into b from public.partner_billing where tenant_id = p_tenant for update;
  if not found then
    raise exception 'ยังไม่ได้ตั้งรอบบิลของร้านนี้' using errcode = 'P0001';
  end if;
  if b.due_on <> p_due then
    return b.due_on;
  end if;
  v_next := date_trunc('month', b.due_on) + case b.cycle when 'yearly' then interval '1 year' else interval '1 month' end;
  v_next := v_next + least(b.due_day, extract(day from v_next + interval '1 month' - interval '1 day')::int) - 1;
  update public.partner_billing set due_on = v_next, last_paid_at = now(), updated_by = auth.uid(), updated_at = now()
   where tenant_id = p_tenant;
  return v_next;
end $$;

/**
 * Per partner I belong to: its shops, open requests, and what it has earned on shops that pay us.
 * A shop's sales and orders are its owner's to share (setup access), so only the day of last use is here.
 */
create or replace function public.partner_dashboard() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'today', (now() at time zone 'Asia/Bangkok')::date,
    'partners', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name,
      'openRequests', (select count(*) from public.sales_leads l where l.partner_id = p.id and l.status in ('new', 'contacted')),
      'commission', (select jsonb_build_object(
          'rate', p.commission_rate,
          'shops', (select count(*) from public.tenants t where t.sold_by_partner_id = p.id and t.managed_by = 'platform'),
          'month', round(coalesce(sum(s.amount) filter (where date_trunc('month', s.settled_at at time zone 'Asia/Bangkok')
                                                            = date_trunc('month', now() at time zone 'Asia/Bangkok')), 0) * p.commission_rate, 2),
          'total', round(coalesce(sum(s.amount), 0) * p.commission_rate, 2))
        from public.subscription_payments s join public.tenants t on t.id = s.tenant_id
       where t.sold_by_partner_id = p.id and s.status = 'successful'),
      'shops', coalesce((select jsonb_agg(jsonb_build_object(
          'id', t.id, 'name', t.name, 'status', t.status, 'plan', pl.name, 'createdAt', t.created_at,
          'ownerJoined', t.owner_user_id is not null,
          'branches', (select count(*) from public.branches b where b.tenant_id = t.id and b.active),
          'branchQuota', coalesce(t.branch_quota_override, pl.branch_quota),
          'accessUntil', (select max(g.expires_at) from public.support_grants g
                           where g.tenant_id = t.id and g.user_id = (select auth.uid()) and g.revoked_at is null
                             and g.starts_at <= now() and g.expires_at > now()),
          'lastUsedOn', (select (max(o.at) at time zone 'Asia/Bangkok')::date from public.branches b
                           cross join lateral (select x.created_at as at from public.orders x where x.branch_id = b.id
                                                order by x.created_at desc limit 1) o where b.tenant_id = t.id),
          'billing', (select jsonb_build_object('cycle', b.cycle, 'fee', b.fee, 'dueOn', b.due_on, 'lastPaidAt', b.last_paid_at)
                        from public.partner_billing b where b.tenant_id = t.id and b.partner_id = p.id)
        ) order by t.created_at desc, t.id)
        from public.tenants t join public.plans pl on pl.key = t.plan_key
       where t.sold_by_partner_id = p.id and t.managed_by = 'partner'), '[]')
    ) order by p.name, p.id)
    from public.partners p where p.id in (select app.my_partner_ids())), '[]'))
$$;

revoke execute on function public.set_partner_billing(uuid, text, numeric, date), public.partner_payment_received(uuid, date),
  public.partner_dashboard() from public, anon;
grant execute on function public.set_partner_billing(uuid, text, numeric, date), public.partner_payment_received(uuid, date),
  public.partner_dashboard() to authenticated;
