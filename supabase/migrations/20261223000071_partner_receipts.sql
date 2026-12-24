-- What a partner has received from its shops: one receipt per round, written together with moving the round on.
--
-- Private to the partner's team, like partner_billing: not the shop, other partners or us. The receipts are the
-- partner's own income, so they stay readable after we take a shop over (with the shop's name as it was then);
-- the shop's current details do not. Nothing is written for rounds received before this table existed.

create table public.partner_receipts (
  id            uuid primary key default gen_random_uuid(),
  partner_id    uuid not null references public.partners (id) on delete cascade,
  tenant_id     uuid references public.tenants (id) on delete set null,
  shop_name     text not null,
  due_on        date not null,
  due_day       int not null check (due_day between 1 and 31), -- to put the round back as it was
  cycle         text not null check (cycle in ('monthly', 'yearly')),
  amount        numeric(12,2) not null check (amount > 0),
  prev_paid_at  timestamptz,
  received_at   timestamptz not null default clock_timestamp(),
  recorded_by   uuid references auth.users (id) on delete set null,
  cancelled_at  timestamptz,
  cancelled_by  uuid references auth.users (id) on delete set null,
  cancel_reason text check (char_length(cancel_reason) between 3 and 200),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index partner_receipts_one_per_round on public.partner_receipts (partner_id, tenant_id, due_on) where cancelled_at is null;
create index partner_receipts_newest on public.partner_receipts (partner_id, received_at desc, id);
create index partner_receipts_shop on public.partner_receipts (tenant_id, received_at desc, id);
create index partner_receipts_recorded_by on public.partner_receipts (recorded_by) where recorded_by is not null;
create index partner_receipts_cancelled_by on public.partner_receipts (cancelled_by) where cancelled_by is not null;
alter table public.partner_receipts enable row level security;
revoke all on public.partner_receipts from public, anon, authenticated;
grant select on public.partner_receipts to authenticated;
create policy "the partner's team reads" on public.partner_receipts for select to authenticated
  using (partner_id in (select app.my_partner_ids()));

create or replace function app.assert_my_partner(p_partner uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_partner is null or p_partner not in (select app.my_partner_ids()) then
    raise exception 'ไม่พบพาร์ตเนอร์นี้' using errcode = 'PT404';
  end if;
end $$;
revoke execute on function app.assert_my_partner(uuid) from public, anon, authenticated;

/** The last receipt of a shop that still counts: the only one that can be cancelled. */
create or replace function app.last_partner_receipt(p_partner uuid, p_tenant uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.partner_receipts r
   where r.partner_id = p_partner and r.tenant_id = p_tenant and r.cancelled_at is null
   order by r.received_at desc, r.id limit 1
$$;
revoke execute on function app.last_partner_receipt(uuid, uuid) from public, anon, authenticated;

/**
 * As before, and it now writes the receipt. p_fee is the amount the person was shown: if a colleague changed it
 * meanwhile, nothing is recorded.
 */
drop function public.partner_payment_received(uuid, date);
create function public.partner_payment_received(p_tenant uuid, p_due date, p_fee numeric default null) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_partner uuid := app.my_partner_of(p_tenant);
  b         public.partner_billing;
  v_next    date;
begin
  select * into b from public.partner_billing where tenant_id = p_tenant for update;
  if not found then
    raise exception 'ยังไม่ได้ตั้งรอบบิลของร้านนี้' using errcode = 'P0001';
  end if;
  if b.due_on <> p_due then
    return b.due_on;
  end if;
  if b.fee <> p_fee then
    raise exception 'ค่าบริการของร้านนี้เพิ่งเปลี่ยน โหลดหน้าใหม่แล้วตรวจยอดอีกครั้ง' using errcode = 'PT409';
  end if;
  -- The due date was set back by hand to a round already received.
  if exists (select 1 from public.partner_receipts r
              where r.partner_id = v_partner and r.tenant_id = p_tenant and r.due_on = b.due_on and r.cancelled_at is null) then
    raise exception 'รอบนี้บันทึกรับเงินไปแล้ว ถ้าบันทึกผิดให้ยกเลิกในประวัติรับเงินก่อน' using errcode = 'P0001';
  end if;
  insert into public.partner_receipts (partner_id, tenant_id, shop_name, due_on, due_day, cycle, amount, prev_paid_at, recorded_by)
  select v_partner, t.id, t.name, b.due_on, b.due_day, b.cycle, b.fee, b.last_paid_at, auth.uid()
    from public.tenants t where t.id = p_tenant;
  v_next := date_trunc('month', b.due_on) + case b.cycle when 'yearly' then interval '1 year' else interval '1 month' end;
  v_next := v_next + least(b.due_day, extract(day from v_next + interval '1 month' - interval '1 day')::int) - 1;
  update public.partner_billing set due_on = v_next, last_paid_at = now(), updated_by = auth.uid(), updated_at = now()
   where tenant_id = p_tenant;
  return v_next;
end $$;

/**
 * Recorded by mistake: the shop's last receipt is marked cancelled and its round is due again. The fee and cycle
 * stay as they are now. Once we have taken the shop over only the receipt changes. Cancelling twice does it once.
 */
create or replace function public.cancel_partner_receipt(p_receipt uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r        public.partner_receipts;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into r from public.partner_receipts where id = p_receipt and partner_id in (select app.my_partner_ids());
  if not found then
    raise exception 'ไม่พบรายการรับเงินนี้' using errcode = 'PT404';
  end if;
  if char_length(v_reason) not between 3 and 200 then
    raise exception 'ใส่เหตุผลที่ยกเลิก 3 ถึง 200 ตัวอักษร' using errcode = 'P0001';
  end if;
  -- Same lock as receiving, so the two never cross; then look again.
  perform 1 from public.partner_billing where tenant_id = r.tenant_id for update;
  select * into r from public.partner_receipts where id = p_receipt for update;
  if r.cancelled_at is not null then
    return;
  end if;
  if r.id is distinct from app.last_partner_receipt(r.partner_id, r.tenant_id) then
    raise exception 'ยกเลิกได้เฉพาะรายการล่าสุดของร้าน' using errcode = 'P0001';
  end if;
  update public.partner_receipts set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason where id = r.id;
  update public.partner_billing b
     set last_paid_at = r.prev_paid_at,
         due_day = case when b.due_on > r.due_on then r.due_day else b.due_day end,
         due_on = least(b.due_on, r.due_on), -- unless someone already set it to an earlier day
         updated_by = auth.uid(), updated_at = now()
    from public.tenants t
   where b.tenant_id = r.tenant_id and b.partner_id = r.partner_id and t.id = b.tenant_id and t.managed_by = 'partner';
end $$;

/** Receipts, newest first, one page at a time; of one shop if given. */
create or replace function public.partner_receipt_list(p_partner uuid, p_tenant uuid default null, p_page int default 1, p_size int default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size int := least(greatest(coalesce(p_size, 20), 1), 200);
begin
  perform app.assert_my_partner(p_partner);
  return jsonb_build_object(
    'total', (select count(*) from public.partner_receipts r where r.partner_id = p_partner and (p_tenant is null or r.tenant_id = p_tenant)),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'shopName', x.shop_name, 'dueOn', x.due_on, 'cycle', x.cycle, 'amount', x.amount, 'receivedAt', x.received_at,
        'recordedBy', app.user_label(x.recorded_by), 'cancelledAt', x.cancelled_at, 'cancelledBy', app.user_label(x.cancelled_by),
        'cancelReason', x.cancel_reason,
        'canCancel', x.cancelled_at is null and x.id = app.last_partner_receipt(x.partner_id, x.tenant_id)) order by x.received_at desc, x.id)
      from (select * from public.partner_receipts r where r.partner_id = p_partner and (p_tenant is null or r.tenant_id = p_tenant)
             order by r.received_at desc, r.id limit v_size offset (least(greatest(coalesce(p_page, 1), 1), 100000) - 1)::bigint * v_size) x), '[]'));
end $$;

/** Received per month for the last 12 (by the day it came in, Bangkok; cancelled ones left out), and the shops that have receipts. */
create or replace function public.partner_income(p_partner uuid, p_tenant uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month timestamp := date_trunc('month', now() at time zone 'Asia/Bangkok');
begin
  perform app.assert_my_partner(p_partner);
  return jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(g, 'YYYY-MM'), 'amount', coalesce(m.amount, 0), 'receipts', coalesce(m.n, 0)) order by g)
                 from generate_series(v_month - interval '11 months', v_month, interval '1 month') g
                 left join (select date_trunc('month', r.received_at at time zone 'Asia/Bangkok') as month, sum(r.amount) as amount, count(*) as n
                              from public.partner_receipts r
                             where r.partner_id = p_partner and r.cancelled_at is null and (p_tenant is null or r.tenant_id = p_tenant)
                               and r.received_at >= (v_month - interval '11 months') at time zone 'Asia/Bangkok'
                             group by 1) m on m.month = g),
    'shops', coalesce((select jsonb_agg(jsonb_build_object('id', s.tenant_id, 'name', s.shop_name) order by s.shop_name, s.tenant_id)
                 from (select distinct on (r.tenant_id) r.tenant_id, r.shop_name from public.partner_receipts r
                        where r.partner_id = p_partner and r.tenant_id is not null order by r.tenant_id, r.received_at desc) s), '[]'));
end $$;

revoke execute on function public.partner_payment_received(uuid, date, numeric), public.cancel_partner_receipt(uuid, text),
  public.partner_receipt_list(uuid, uuid, int, int), public.partner_income(uuid, uuid) from public, anon;
grant execute on function public.partner_payment_received(uuid, date, numeric), public.cancel_partner_receipt(uuid, text),
  public.partner_receipt_list(uuid, uuid, int, int), public.partner_income(uuid, uuid) to authenticated;
