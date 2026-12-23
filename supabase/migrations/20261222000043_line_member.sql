-- LINE for members: the shop's LIFF page (points, coupons, invite a friend,
-- news consent) and coupons sent as LINE messages.
--
--  * Each shop connects its own LINE Login channel, LIFF app and Messaging API
--    token (docs/line-setup.md). Until then the pages say LINE is not set up.
--  * Customers are not signed in to our auth. The API verifies their LINE ID
--    token with LINE, then calls the line_* functions as the service role with
--    the verified LINE user id; nobody else may call them.
--  * The Messaging API token lives in Supabase Vault: owners can set or remove
--    it, never read it back; only the service role reads it, to send.
--  * Coupons go only to members with LINE who said yes to news and offers,
--    checked when queued and again just before sending. A send keeps its id as
--    LINE's retry key, so a retry never delivers the same coupon twice.
--  * A friend who opens an invitation and joins gets a pending claim; staff see
--    it with the member's coupons and every referral rule still applies at the
--    counter.

-- -----------------------------------------------------------------------------
-- Settings
-- -----------------------------------------------------------------------------
alter table public.tenants add column logo_path text
  check (logo_path ~ ('^' || id::text || '/logo/[A-Za-z0-9._-]{1,80}$'));
grant update (logo_path) on public.tenants to authenticated;

create table public.line_settings (
  tenant_id         uuid primary key references public.tenants (id) on delete cascade,
  liff_id           text check (liff_id ~ '^\d{6,20}-[A-Za-z0-9]{8}$'),
  message_secret_id uuid,
  token_set_at      timestamptz,
  updated_at        timestamptz not null default now(),
  check ((message_secret_id is null) = (token_set_at is null))
);
alter table public.line_settings enable row level security;
create policy "read line settings" on public.line_settings for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('tenant.update')) or tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
revoke all on public.line_settings from anon, authenticated;
grant select (tenant_id, liff_id, token_set_at, updated_at) on public.line_settings to authenticated;
create trigger audit after insert or update or delete on public.line_settings for each row execute function app.audit();

create or replace function public.save_line_settings(p_tenant uuid, p_channel text, p_liff text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_channel text := nullif(trim(p_channel), '');
  v_liff    text := nullif(trim(p_liff), '');
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.update')) then
    raise exception 'เฉพาะเจ้าของร้านตั้งค่า LINE ได้' using errcode = 'PT403';
  end if;
  if v_channel is not null and v_channel !~ '^\d{6,20}$' then
    raise exception 'Channel ID เป็นตัวเลขเท่านั้น' using errcode = 'P0001';
  end if;
  if v_liff is not null and (v_liff !~ '^\d{6,20}-[A-Za-z0-9]{8}$' or split_part(v_liff, '-', 1) is distinct from v_channel) then
    raise exception 'LIFF ID ต้องขึ้นต้นด้วย Channel ID เดียวกัน เช่น 1234567890-AbCdEfGh' using errcode = 'P0001';
  end if;
  update public.tenants set line_login_channel_id = v_channel where id = p_tenant;
  insert into public.line_settings (tenant_id, liff_id) values (p_tenant, v_liff)
  on conflict (tenant_id) do update set liff_id = excluded.liff_id, updated_at = now();
end $$;

-- Store (or with null, remove) the Messaging API channel access token.
create or replace function public.save_line_token(p_tenant uuid, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_secret uuid;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.update')) then
    raise exception 'เฉพาะเจ้าของร้านตั้งค่า LINE ได้' using errcode = 'PT403';
  end if;
  insert into public.line_settings (tenant_id) values (p_tenant) on conflict (tenant_id) do nothing;
  select message_secret_id into v_secret from public.line_settings where tenant_id = p_tenant for update;
  if p_token is null then
    update public.line_settings set message_secret_id = null, token_set_at = null, updated_at = now() where tenant_id = p_tenant;
    delete from vault.secrets where id = v_secret;
    return;
  end if;
  if length(p_token) not between 50 and 400 or p_token !~ '^[A-Za-z0-9+/=._-]+$' then
    raise exception 'Channel access token ไม่ถูกต้อง คัดลอกมาให้ครบทั้งบรรทัด' using errcode = 'P0001';
  end if;
  if v_secret is null then
    v_secret := vault.create_secret(p_token, 'line_message_token:' || p_tenant);
  else
    perform vault.update_secret(v_secret, p_token);
  end if;
  update public.line_settings set message_secret_id = v_secret, token_set_at = now(), updated_at = now() where tenant_id = p_tenant;
end $$;

-- A deleted shop's token goes with it.
create or replace function app.drop_line_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.message_secret_id;
  return old;
end $$;
create trigger drop_secret after delete on public.line_settings
  for each row when (old.message_secret_id is not null) execute function app.drop_line_secret();

create or replace function public.line_message_token(p_tenant uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from public.line_settings l
    join vault.decrypted_secrets s on s.id = l.message_secret_id
   where l.tenant_id = p_tenant
$$;

-- What the LIFF page shows before anyone is known. Null: no such shop, or LINE
-- is not connected.
create or replace function public.liff_shop(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'legalName', t.legal_name, 'slug', t.slug, 'theme', t.theme,
           'logoPath', t.logo_path, 'liffId', l.liff_id,
           'invite', (select jsonb_build_object('promotion', p.name, 'kind', p.kind, 'value', p.value,
                                                'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal)
                        from public.referral_programs r join public.promotions p on p.id = r.friend_promotion_id
                       where r.tenant_id = t.id and r.enabled and p.active
                         and (p.starts_at is null or p.starts_at <= now()) and (p.ends_at is null or p.ends_at > now())))
    from public.tenants t join public.line_settings l on l.tenant_id = t.id
   where t.id = p_tenant and t.status in ('trial', 'active')
     and l.liff_id is not null and t.line_login_channel_id is not null
$$;

-- -----------------------------------------------------------------------------
-- Referral claims and the member's own page
-- -----------------------------------------------------------------------------
create table public.referral_claims (
  friend_id   uuid primary key,
  tenant_id   uuid not null,
  referrer_id uuid not null,
  created_at  timestamptz not null default now(),
  check (friend_id <> referrer_id),
  foreign key (friend_id, tenant_id) references public.customers (id, tenant_id) on delete cascade,
  foreign key (referrer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.referral_claims (referrer_id);
alter table public.referral_claims enable row level security;
create policy "read claims" on public.referral_claims for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
revoke all on public.referral_claims from anon;
revoke insert, update, delete on public.referral_claims from authenticated;

-- As in 0039; without a bill (a claim) every paid bill counts.
create or replace function app.referral_problem(p_tenant uuid, p_referrer uuid, p_friend uuid, p_bill uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  prog public.referral_programs;
  f    public.customers;
begin
  select * into prog from public.referral_programs where tenant_id = p_tenant and enabled;
  if not found then return 'ร้านยังไม่เปิดระบบชวนเพื่อน'; end if;
  if p_friend is null then return 'เลือกสมาชิก (เพื่อนที่ถูกชวน) ก่อนใส่โค้ดชวนเพื่อน'; end if;
  if p_friend = p_referrer then return 'ใช้โค้ดชวนเพื่อนของตัวเองไม่ได้'; end if;
  select * into f from public.customers where id = p_friend;
  if exists (select 1 from public.referrals where tenant_id = p_tenant and referee_id = p_friend) then
    return 'สมาชิกนี้เคยใช้โค้ดชวนเพื่อนแล้ว';
  end if;
  if exists (select 1 from public.bills where customer_id = p_friend and status = 'paid' and id is distinct from p_bill) then
    return 'โค้ดชวนเพื่อนใช้ได้กับบิลแรกของสมาชิกใหม่เท่านั้น';
  end if;
  if f.first_seen_at < now() - make_interval(days => prog.new_member_days) then
    return format('โค้ดชวนเพื่อนใช้ได้กับสมาชิกที่สมัครไม่เกิน %s วัน', prog.new_member_days);
  end if;
  return null;
end $$;

-- A member's referral code, made the first time. Callers check who may ask.
create or replace function app.referral_code_of(p_customer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c    public.customers;
  code text;
begin
  select * into c from public.customers where id = p_customer for update;
  if c.referral_code is not null then return c.referral_code; end if;
  loop
    code := 'REF' || app.random_code(6);
    exit when not exists (select 1 from public.customers where tenant_id = c.tenant_id and referral_code = code);
  end loop;
  update public.customers set referral_code = code where id = c.id;
  return code;
end $$;

create or replace function public.member_referral_code(p_customer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.customers where id = p_customer;
  if v_tenant is null or v_tenant not in (select app.my_tenant_ids('member.read')) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  if not exists (select 1 from public.referral_programs where tenant_id = v_tenant and enabled) then
    raise exception 'ร้านยังไม่เปิดระบบชวนเพื่อน' using errcode = 'P0001';
  end if;
  return app.referral_code_of(p_customer);
end $$;

-- Coupons a member can still use, and the friend discount of a pending claim
-- (its code is the referrer's), so one tap at the counter applies either.
create or replace function app.coupons_of(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'promotion', x.name, 'kind', x.kind, 'value', x.value,
                                               'maxDiscount', x.max_discount, 'minSubtotal', x.min_subtotal, 'endsAt', x.ends_at)
                            order by x.claim desc, x.ends_at nulls last, x.at), '[]'::jsonb)
    from (
      select c.code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, p.ends_at, c.created_at as at, false as claim
        from public.promotion_codes c join public.promotions p on p.id = c.promotion_id
       where c.customer_id = p_customer and p.active and (p.ends_at is null or p.ends_at > now())
         and c.revoked_at is null and (c.max_uses is null or c.uses < c.max_uses)
      union all
      select r.referral_code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, p.ends_at, rc.created_at, true
        from public.referral_claims rc
        join public.customers r on r.id = rc.referrer_id and r.referral_code is not null
        join public.referral_programs g on g.tenant_id = rc.tenant_id
        join public.promotions p on p.id = g.friend_promotion_id and p.active and (p.ends_at is null or p.ends_at > now())
       where rc.friend_id = p_customer
         and app.referral_problem(rc.tenant_id, rc.referrer_id, rc.friend_id, null) is null
    ) x
$$;

create or replace function public.member_coupons(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.coupons_of(cu.id) from public.customers cu
                    where cu.id = p_customer and cu.tenant_id in (select app.my_tenant_ids('member.read'))), '[]'::jsonb)
$$;

-- The member behind a verified LINE id (service role only, like all line_*).
create or replace function app.line_customer(p_tenant uuid, p_line_user_id text) returns public.customers
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.customers;
begin
  select * into c from public.customers
   where tenant_id = p_tenant and line_user_id = p_line_user_id and privacy_consented_at is not null;
  if not found then
    raise exception 'สมัครสมาชิกก่อน' using errcode = 'P0001';
  end if;
  return c;
end $$;

-- Null until they joined (agreed to the privacy notice).
create or replace function public.line_member_home(p_tenant uuid, p_line_user_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers;
begin
  select * into c from public.customers
   where tenant_id = p_tenant and line_user_id = p_line_user_id and privacy_consented_at is not null;
  if not found then return null; end if;
  return jsonb_build_object(
    'name', c.display_name, 'points', c.points, 'hasPhone', c.phone is not null,
    'marketing', c.marketing_consent_at is not null,
    'referralCode', case when exists (select 1 from public.referral_programs where tenant_id = p_tenant and enabled)
                         then app.referral_code_of(c.id) end,
    'coupons', app.coupons_of(c.id));
end $$;

-- Staff find members by phone. A number another member already has is refused
-- without saying whose it is; linking the two is for staff.
create or replace function public.line_set_phone(p_tenant uuid, p_line_user_id text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c       public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_phone text := app.thai_phone(p_phone);
begin
  if c.phone is not distinct from v_phone then return; end if;
  if c.phone is not null then
    raise exception 'เปลี่ยนเบอร์โทรได้ที่ร้าน แจ้งพนักงาน' using errcode = 'P0001';
  end if;
  begin
    update public.customers set phone = v_phone where id = c.id;
  exception when unique_violation then
    raise exception 'ใช้เบอร์นี้ไม่ได้ แจ้งพนักงานที่ร้านให้ช่วยตรวจ' using errcode = 'P0001';
  end;
end $$;

-- News and offers, on or off, by the customer (PDPA: as easy to withdraw as to give).
create or replace function public.line_set_marketing(p_tenant uuid, p_line_user_id text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
begin
  update public.customers
     set marketing_consent_at = case when p_on then coalesce(marketing_consent_at, now()) end
   where id = c.id;
end $$;

-- A friend takes up an invitation; the first one stands until it is used.
create or replace function public.line_claim_referral(p_tenant uuid, p_line_user_id text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c        public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_ref    uuid;
  problem  text;
begin
  if c.phone is null then
    raise exception 'ใส่เบอร์โทรก่อน พนักงานใช้เบอร์นี้หาส่วนลดของคุณ' using errcode = 'P0001';
  end if;
  select id into v_ref from public.customers
   where tenant_id = p_tenant and referral_code = upper(trim(coalesce(p_code, '')));
  if not found then raise exception 'ลิงก์ชวนเพื่อนนี้ใช้ไม่ได้แล้ว' using errcode = 'P0001'; end if;
  problem := app.referral_problem(p_tenant, v_ref, c.id, null);
  if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;
  insert into public.referral_claims (friend_id, tenant_id, referrer_id) values (c.id, p_tenant, v_ref)
  on conflict (friend_id) do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- Coupons sent as LINE messages
-- -----------------------------------------------------------------------------
create table public.line_coupon_sends (
  -- Also LINE's X-Line-Retry-Key.
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  promotion_id uuid not null,
  customer_id  uuid not null,
  code_id      uuid not null references public.promotion_codes (id) on delete cascade,
  status       text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  error        text check (length(error) <= 100),
  first_try_at timestamptz,
  taken_at     timestamptz,
  sent_at      timestamptz,
  created_by   uuid references auth.users (id) default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete cascade,
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.line_coupon_sends (promotion_id, status);
create index on public.line_coupon_sends (customer_id);
create index on public.line_coupon_sends (code_id);
create index on public.line_coupon_sends (created_by);
alter table public.line_coupon_sends enable row level security;
create policy "read line sends" on public.line_coupon_sends for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
revoke all on public.line_coupon_sends from anon;
revoke insert, update, delete on public.line_coupon_sends from authenticated;

create or replace function app.coupon_promotion(p_promotion uuid) returns public.promotions
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.promotions;
begin
  select * into p from public.promotions where id = p_promotion;
  if not found or p.tenant_id not in (select app.my_brand_tenant_ids('promo.manage')) then
    raise exception 'ไม่พบโปรโมชัน' using errcode = 'PT404';
  end if;
  if p.audience <> 'coupon' then
    raise exception 'ส่งได้เฉพาะโปรโมชันประเภทคูปอง' using errcode = 'P0001';
  end if;
  return p;
end $$;

-- Members a coupon may be sent to: on LINE, said yes to news and offers, not
-- already holding an unused coupon of it, and under its per-member limit.
create or replace function app.line_coupon_audience(p public.promotions) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select cu.id from public.customers cu
   where cu.tenant_id = p.tenant_id and cu.line_user_id is not null and cu.marketing_consent_at is not null
     and not exists (select 1 from public.promotion_codes c
                      where c.promotion_id = p.id and c.customer_id = cu.id and c.uses = 0 and c.revoked_at is null)
     and (p.per_customer_limit is null or p.per_customer_limit >
          (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id and r.customer_id = cu.id))
$$;

create or replace function public.line_coupon_status(p_promotion uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.promotions := app.coupon_promotion(p_promotion);
begin
  return (
    select jsonb_build_object(
      'connected', exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null),
      'eligible', (select count(*) from app.line_coupon_audience(p)),
      'waiting', count(*) filter (where status in ('queued', 'sending')),
      'sent', count(*) filter (where status = 'sent'),
      'failed', count(*) filter (where status = 'failed'),
      'skipped', count(*) filter (where status = 'skipped'),
      'lastSentAt', max(sent_at))
      from public.line_coupon_sends where promotion_id = p.id);
end $$;

-- Issue a personal coupon to each member it may be sent to (500 at a time) and queue the messages.
create or replace function public.queue_line_coupons(p_promotion uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  p       public.promotions := app.coupon_promotion(p_promotion);
  problem text;
  who     uuid;
  v       text;
  v_code  uuid;
  n       int := 0;
begin
  perform 1 from public.promotions where id = p.id for update; -- two presses never send twice
  if not p.active then problem := 'โปรโมชันนี้ปิดอยู่';
  elsif p.ends_at <= now() then problem := 'โปรโมชันนี้หมดเวลาแล้ว';
  elsif not exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null) then
    problem := 'ร้านยังไม่ได้เชื่อม LINE Messaging API';
  end if;
  if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;

  for who in select a from app.line_coupon_audience(p) a limit 500 loop
    loop
      v := 'C' || app.random_code(7);
      exit when not exists (select 1 from public.promotion_codes where tenant_id = p.tenant_id and code = v);
    end loop;
    insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
    values (p.tenant_id, p.id, v, who, 1, 'batch') returning id into v_code;
    insert into public.line_coupon_sends (tenant_id, promotion_id, customer_id, code_id) values (p.tenant_id, p.id, who, v_code);
    n := n + 1;
  end loop;
  if n = 0 then
    raise exception 'ไม่มีสมาชิกที่ส่งให้ได้ (ต้องเชื่อม LINE ยินยอมรับข่าวสาร และยังไม่มีคูปองนี้)' using errcode = 'P0001';
  end if;
  return n;
end $$;

-- Put failed messages back in the queue (same id, so LINE drops a duplicate).
create or replace function public.retry_line_coupons(p_promotion uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  p public.promotions := app.coupon_promotion(p_promotion);
  n int;
begin
  update public.line_coupon_sends set status = 'queued', error = null where promotion_id = p.id and status = 'failed';
  get diagnostics n = row_count;
  return n;
end $$;

-- Take the next messages to send. Members who withdrew consent since are
-- skipped and their unsent coupon revoked. A send whose server died is taken
-- again after 2 minutes, while LINE still remembers its retry key (24 hours).
create or replace function public.take_line_coupons(p_promotion uuid, p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p     public.promotions := app.coupon_promotion(p_promotion);
  batch jsonb;
begin
  with gone as (
    update public.line_coupon_sends s set status = 'skipped'
      from public.customers cu
     where s.promotion_id = p.id and s.status = 'queued' and cu.id = s.customer_id
       and (cu.marketing_consent_at is null or cu.line_user_id is null)
    returning s.code_id)
  update public.promotion_codes set revoked_at = now() where id in (select code_id from gone) and uses = 0;

  update public.line_coupon_sends set status = 'failed', error = 'unknown'
   where promotion_id = p.id and status = 'sending' and taken_at < now() - interval '2 minutes'
     and first_try_at < now() - interval '23 hours';

  with picked as (
    select s.id from public.line_coupon_sends s
     where s.promotion_id = p.id
       and (s.status = 'queued' or (s.status = 'sending' and s.taken_at < now() - interval '2 minutes'))
     order by s.created_at, s.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
       for update skip locked),
  taken as (
    update public.line_coupon_sends s
       set status = 'sending', taken_at = now(), first_try_at = coalesce(s.first_try_at, now())
      from picked where picked.id = s.id
    returning s.id, s.customer_id, s.code_id)
  select jsonb_build_object('tenantId', p.tenant_id, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
             'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
             'sends', coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'to', cu.line_user_id, 'code', c.code)), '[]'::jsonb))
    into batch
    from taken t join public.customers cu on cu.id = t.customer_id join public.promotion_codes c on c.id = t.code_id;
  return batch;
end $$;

-- What LINE answered: sent, failed, or back to the queue (LINE busy, quota used up).
create or replace function public.finish_line_coupons(p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.line_coupon_sends s
     set status = r.status, error = left(r.error, 100), sent_at = case when r.status = 'sent' then now() end
    from jsonb_to_recordset(p_results) as r(id uuid, status text, error text)
   where s.id = r.id and s.status = 'sending' and r.status in ('sent', 'failed', 'queued')
$$;

revoke execute on function app.drop_line_secret, app.referral_problem, app.referral_code_of, app.coupons_of, app.line_customer,
  app.coupon_promotion, app.line_coupon_audience from public, anon, authenticated;
revoke execute on function public.save_line_settings, public.save_line_token, public.line_coupon_status, public.queue_line_coupons,
  public.retry_line_coupons, public.take_line_coupons from public, anon;
grant execute on function public.save_line_settings, public.save_line_token, public.line_coupon_status, public.queue_line_coupons,
  public.retry_line_coupons, public.take_line_coupons to authenticated;
revoke execute on function public.liff_shop from public;
grant execute on function public.liff_shop to anon, authenticated;
revoke execute on function public.line_message_token, public.line_member_home, public.line_set_phone, public.line_set_marketing,
  public.line_claim_referral, public.finish_line_coupons from public, anon, authenticated;
grant execute on function public.line_message_token, public.line_member_home, public.line_set_phone, public.line_set_marketing,
  public.line_claim_referral, public.finish_line_coupons to service_role;
