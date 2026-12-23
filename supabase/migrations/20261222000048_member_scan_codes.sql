-- =============================================================================
-- A member shows a QR at the counter: "this is me", or "this is me, use this coupon".
--
--  * The QR holds only a random 8-digit code, also shown for typing. It says nothing
--    about the member, works once, in their shop, for 2 minutes; showing a new one
--    replaces the old, so a screenshot is soon worthless.
--  * Scanning puts the member on the bill, then applies the coupon through
--    apply_promo_code: the same rules as a typed code. A coupon that can't be used
--    here leaves the member on the bill and says why.
-- =============================================================================
create table public.member_scan_codes (
  customer_id uuid primary key,
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  code        text not null check (code ~ '^\d{8}$'),
  -- The coupon to apply (a code from the member's own wallet), or null for the member only.
  coupon      text,
  expires_at  timestamptz not null default now() + interval '2 minutes',
  unique (tenant_id, code),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
-- Reached only through the two functions below.
alter table public.member_scan_codes enable row level security;
revoke all on public.member_scan_codes from anon, authenticated;

create function public.line_scan_code(p_tenant uuid, p_line_user_id text, p_coupon text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c      public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_code text;
begin
  if p_coupon is not null and not app.coupons_of(c.id) @> jsonb_build_array(jsonb_build_object('code', p_coupon)) then
    raise exception 'คูปองนี้ใช้ไม่ได้แล้ว' using errcode = 'P0001';
  end if;
  delete from public.member_scan_codes where tenant_id = p_tenant and (expires_at <= now() or customer_id = c.id);
  loop
    -- 48 random bits from the uuid generator: random() could be predicted.
    v_code := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint % 100000000)::text, 8, '0');
    insert into public.member_scan_codes (customer_id, tenant_id, code, coupon) values (c.id, p_tenant, v_code, p_coupon)
      on conflict (tenant_id, code) do nothing;
    exit when found;
  end loop;
  -- Seconds, not a time: the phone's clock may be wrong.
  return jsonb_build_object('code', v_code, 'expiresIn', 120);
end $$;

create function public.scan_member_code(p_bill uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b         public.bills := app.bill_for_discount(p_bill, 'bill.settle');
  s         public.member_scan_codes;
  v_promo   jsonb;
  v_problem text;
begin
  -- Deleting is what makes it work once; if anything below fails, it comes back.
  delete from public.member_scan_codes where tenant_id = b.tenant_id and code = p_code and expires_at > now() returning * into s;
  if not found then
    raise exception 'QR หมดอายุหรือถูกใช้แล้ว ให้ลูกค้าเปิด QR ใหม่' using errcode = 'P0001';
  end if;
  -- Choosing the same member again would clear the points already put on the bill.
  if b.customer_id is distinct from s.customer_id then
    perform public.set_bill_member(p_bill, s.customer_id);
  end if;
  if s.coupon is not null then
    begin
      v_promo := public.apply_promo_code(p_bill, s.coupon);
    exception when sqlstate 'P0001' then
      v_problem := sqlerrm;
    end;
  end if;
  return jsonb_build_object('member', (select display_name from public.customers where id = s.customer_id),
    'promotion', v_promo ->> 'promotion', 'amount', (v_promo ->> 'amount')::numeric, 'problem', v_problem);
end $$;

revoke execute on function public.line_scan_code from public, anon, authenticated;
grant execute on function public.line_scan_code to service_role;
revoke execute on function public.scan_member_code from public, anon;
grant execute on function public.scan_member_code to authenticated;
