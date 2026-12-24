-- Shops on the old Growth and Chain move to Pro and the new Chain. What the new plan includes starts now;
-- its price starts at the next payment, and the owner is told what that will be.
-- A shop with its own agreed price stays where it is.
create function app.move_shops(p_from text, p_to text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  n int := 0;
begin
  for s in
    select t.id, t.status, t.managed_by, tt.cycle, p.name
      from public.tenants t join public.tenant_terms tt on tt.tenant_id = t.id join public.plans p on p.key = p_to
     where t.plan_key = p_from and tt.deal_monthly is null and tt.deal_yearly is null
       for update of t
  loop
    perform app.agree_terms(s.id, p_to, s.cycle);
    update public.tenants set plan_key = p_to where id = s.id;
    if s.managed_by = 'platform' and s.status in ('trial', 'active') then
      perform app.notify_owners(s.id, 'plan_changed', 'ร้านย้ายไปแพ็กเกจ ' || s.name || ' แล้ว',
        'ใช้ส่วนเสริมได้ครบทันที รอบชำระถัดไป ' || to_char(app.plan_price(s.id, p_to, s.cycle), 'FM999,999,990')
          || ' บาทต่อ' || case s.cycle when 'yearly' then 'ปี' else 'เดือน' end || ' คิดตามสาขาที่เปิดอยู่',
        '/t/' || s.id || '/plan');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.move_shops(text, text) from public, anon, authenticated;

create or replace function public.due_subscription_renewals(p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  due jsonb;
begin
  with shops as (
    select t.id, t.plan_key, tt.cycle, app.plan_price(t.id, t.plan_key, tt.cycle) as price, app.billed_branches(t.id, t.plan_key) as branches, pl.name, c.customer_id
      from public.tenants t
      join public.subscription_cards c on c.tenant_id = t.id and c.auto_renew
      join public.plans pl on pl.key = t.plan_key
      join public.tenant_terms tt on tt.tenant_id = t.id
     where app.plan_price(t.id, t.plan_key, tt.cycle) > 0 and t.status = 'active' and t.managed_by = 'platform' and t.paid_until < now() + interval '1 day'
       and not exists (select 1 from public.subscription_payments p
                        where p.tenant_id = t.id and (p.status = 'pending' and p.method = 'card'
                           or p.automatic and p.created_at > now() - interval '20 hours'))
       -- A shop moved to another plan has a week to see its new price before a card is charged for it.
       and (tt.agreed_at < now() - interval '7 days'
            or t.plan_key = (select p.plan_key from public.subscription_payments p
                              where p.tenant_id = t.id and p.status = 'successful' order by p.settled_at desc limit 1))
       and (select count(*) from public.subscription_payments p
             where p.tenant_id = t.id and p.automatic and p.status <> 'successful'
               and p.created_at > t.paid_until - interval '2 days') < 4
     order by t.paid_until limit least(greatest(coalesce(p_limit, 50), 1), 200)
       for update of t skip locked),
  made as (
    insert into public.subscription_payments (tenant_id, plan_key, cycle, amount, branches, method, automatic)
    select id, plan_key, cycle, price, branches, 'card', true from shops returning id, tenant_id, amount)
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'tenantId', m.tenant_id, 'amount', m.amount,
                                               'planName', s.name, 'cycle', s.cycle, 'customerId', s.customer_id)), '[]'::jsonb)
    into due from made m join shops s on s.id = m.tenant_id;
  return due;
end $function$;

select app.move_shops('growth', 'pro'), app.move_shops('chain', 'chain_branch');
