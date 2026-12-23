-- Customers enter a promotion code themselves from the table's QR page.
--
--  * The code is kept with the party (one per table session). Nothing is
--    discounted yet: staff see it at checkout and apply it with one tap, and
--    apply_promo_code() checks every rule against the real bill.
--  * qr_set_promo_code() answers {ok, message} instead of raising, because a
--    refused try must still be counted: 10 wrong codes per party, then only
--    staff can enter one. That stops guessing codes from a phone, on top of
--    the API's rate limit.

create table public.session_promo_codes (
  session_id uuid primary key,
  tenant_id  uuid not null,
  branch_id  uuid not null,
  -- null: none now (removed, or only wrong tries so far).
  code       text check (code ~ '^[A-Z0-9][A-Z0-9-]{3,19}$'),
  bad_tries  int not null default 0 check (bad_tries >= 0),
  entered_at timestamptz not null default now(),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.session_promo_codes (branch_id);

alter table public.session_promo_codes enable row level security;
create policy "read session codes" on public.session_promo_codes for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')));
revoke all on public.session_promo_codes from anon;
revoke insert, update, delete on public.session_promo_codes from authenticated;
alter publication supabase_realtime add table public.session_promo_codes;

-- What a code gives, for the customer: {ok: true, promotion, ...} or {ok: false, message}.
-- Checks what can be known without the bill and the member; the counter checks the rest.
create or replace function app.promo_code_info(p_tenant uuid, p_branch uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.promotions;
  c public.promotion_codes;
  problem text;
begin
  if p_code ~ '^REF' then
    if exists (select 1 from public.customers where tenant_id = p_tenant and referral_code = p_code) then
      select p2.* into p from public.referral_programs r join public.promotions p2 on p2.id = r.friend_promotion_id
       where r.tenant_id = p_tenant and r.enabled;
    end if;
  else
    select * into c from public.promotion_codes where tenant_id = p_tenant and code = p_code;
    if found then
      select * into p from public.promotions where id = c.promotion_id and audience <> 'referral_friend';
    end if;
  end if;
  if p.id is null then return jsonb_build_object('ok', false, 'message', 'ไม่พบโค้ดนี้'); end if;
  problem := coalesce(app.promo_closed(p, p_branch), app.promo_used_up(p, c));
  if problem is not null then return jsonb_build_object('ok', false, 'message', problem); end if;
  return jsonb_build_object('ok', true, 'code', p_code, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
    'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal,
    'needsMember', p.members_only or c.customer_id is not null, 'referral', p_code ~ '^REF');
end $$;

-- The party's code and whether the shop has anything to enter a code for.
create or replace function public.qr_promo(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c record;
  v_code text;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;
  select code into v_code from public.session_promo_codes where session_id = c.session_id;
  return jsonb_build_object(
    'available', c.qr_enabled and c.session_id is not null and (
      exists (select 1 from public.promotions p where p.tenant_id = c.tenant_id and p.audience in ('code', 'coupon', 'referral_reward')
                 and app.promo_closed(p, c.branch_id) is null)
      or exists (select 1 from public.referral_programs where tenant_id = c.tenant_id and enabled)),
    'entered', case when v_code is not null then app.promo_code_info(c.tenant_id, c.branch_id, v_code) || jsonb_build_object('code', v_code) end,
    -- Staff have put a promotion on one of the party's bills.
    'applied', exists (select 1 from public.bills where session_id = c.session_id and status <> 'voided' and promotion_id is not null));
end $$;

-- Enter a code (null takes it off).
create or replace function public.qr_set_promo_code(p_token uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c       record;
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_tries int;
  info    jsonb;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;
  if c.session_id is null or not c.qr_enabled then
    raise exception 'โต๊ะนี้ยังไม่เปิด เรียกพนักงานเพื่อเปิดโต๊ะ' using errcode = 'P0001';
  end if;
  insert into public.session_promo_codes (session_id, tenant_id, branch_id)
  values (c.session_id, c.tenant_id, c.branch_id) on conflict (session_id) do nothing;
  -- One try at a time per party, so parallel requests can't slip past the count.
  select bad_tries into v_tries from public.session_promo_codes where session_id = c.session_id for update;
  if v_code = '' then
    update public.session_promo_codes set code = null where session_id = c.session_id;
    return jsonb_build_object('ok', true);
  end if;
  if v_tries >= 10 then
    return jsonb_build_object('ok', false, 'message', 'ลองโค้ดผิดหลายครั้งแล้ว ให้พนักงานใส่โค้ดตอนเช็กบิลแทน');
  end if;
  info := case when v_code ~ '^[A-Z0-9][A-Z0-9-]{3,19}$' then app.promo_code_info(c.tenant_id, c.branch_id, v_code)
               else jsonb_build_object('ok', false, 'message', 'ไม่พบโค้ดนี้') end;
  if (info ->> 'ok')::boolean then
    update public.session_promo_codes set code = v_code, entered_at = now() where session_id = c.session_id;
  else
    update public.session_promo_codes set bad_tries = bad_tries + 1 where session_id = c.session_id;
  end if;
  return info;
end $$;

revoke execute on function app.promo_code_info from public, anon, authenticated;
revoke execute on function public.qr_promo, public.qr_set_promo_code from public;
grant execute on function public.qr_promo, public.qr_set_promo_code to anon, authenticated;
