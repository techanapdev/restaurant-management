-- =============================================================================
-- The member's area in LINE: points history, rewards for points, a wallet for
-- codes, promotions, news / new dishes / member perks, and their bookings.
--
--  * Built on what exists: a reward is a coupon promotion with a price in
--    points; the wallet is promotion_codes; bookings are reservations.
--  * As in 0043, customers are not signed in to our auth: the line_* functions
--    run as the service role after LINE verified who is calling.
--  * News goes to LINE only for members who said yes to news and offers,
--    checked when queued and again just before sending. The shop pays LINE.
--  * Bookings are linked by the booking's own secret token, never by the phone
--    number a member typed: that number is not verified.
-- =============================================================================

alter table public.promotions
  add column show_to_members boolean not null default false,
  -- Only a code anyone may use can be shown to everyone.
  add constraint promotions_shown_check check (not show_to_members or audience = 'code');

-- -----------------------------------------------------------------------------
-- Rewards
-- -----------------------------------------------------------------------------
create table public.rewards (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  promotion_id uuid not null,
  points       int not null check (points between 1 and 1000000),
  -- Null: no limit.
  stock        int check (stock >= 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (id, tenant_id),
  unique (promotion_id),
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete cascade
);
create index on public.rewards (tenant_id);

create or replace function app.reward_is_coupon() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.promotions where id = new.promotion_id and audience = 'coupon') then
    raise exception 'ของรางวัลต้องเป็นโปรโมชันประเภทคูปอง' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger is_coupon before insert or update of promotion_id on public.rewards for each row execute function app.reward_is_coupon();
create trigger audit after insert or update or delete on public.rewards for each row execute function app.audit();

create table public.reward_redemptions (
  -- Made by the phone: asking twice never takes points twice.
  id           uuid primary key,
  tenant_id    uuid not null,
  customer_id  uuid not null,
  promotion_id uuid not null,
  code_id      uuid references public.promotion_codes (id) on delete set null,
  points       int not null,
  created_at   timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade,
  foreign key (promotion_id, tenant_id) references public.promotions (id, tenant_id) on delete cascade
);
create index on public.reward_redemptions (customer_id);
create index on public.reward_redemptions (promotion_id);
create index on public.reward_redemptions (code_id);

alter table public.promotion_codes drop constraint promotion_codes_source_check;
alter table public.promotion_codes add constraint promotion_codes_source_check check (source in ('manual', 'batch', 'referral', 'reward'));

-- -----------------------------------------------------------------------------
-- Wallet: codes a member keeps
-- -----------------------------------------------------------------------------
create table public.member_saved_codes (
  customer_id uuid not null,
  code_id     uuid not null,
  tenant_id   uuid not null,
  created_at  timestamptz not null default now(),
  primary key (customer_id, code_id),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade,
  foreign key (code_id, tenant_id) references public.promotion_codes (id, tenant_id) on delete cascade
);
create index on public.member_saved_codes (code_id);

-- Wrong codes typed in the last hour, so codes can't be guessed.
create table public.member_code_tries (
  customer_id uuid primary key,
  tenant_id   uuid not null,
  bad_tries   int not null default 0,
  since       timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- News, new dishes and member perks
-- -----------------------------------------------------------------------------
create table public.member_posts (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  kind         text not null check (kind in ('news', 'menu', 'perk')),
  title        text not null check (length(trim(title)) between 1 and 80),
  body         text check (length(body) <= 500),
  -- A new dish: its photo and price come from the menu.
  menu_item_id uuid,
  ends_at      timestamptz,
  active       boolean not null default true,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete set null (menu_item_id)
);
create index on public.member_posts (tenant_id, created_at desc);
create index on public.member_posts (menu_item_id);
create index on public.member_posts (created_by);
create trigger audit after insert or update or delete on public.member_posts for each row execute function app.audit();

create table public.line_post_sends (
  -- Also LINE's retry key.
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  post_id      uuid not null,
  customer_id  uuid not null,
  status       text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  error        text,
  created_at   timestamptz not null default now(),
  first_try_at timestamptz,
  taken_at     timestamptz,
  sent_at      timestamptz,
  unique (post_id, customer_id),
  foreign key (post_id, tenant_id) references public.member_posts (id, tenant_id) on delete cascade,
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.line_post_sends (post_id, status);
create index on public.line_post_sends (customer_id);

alter table public.rewards enable row level security;
alter table public.reward_redemptions enable row level security;
alter table public.member_saved_codes enable row level security;
alter table public.member_code_tries enable row level security;
alter table public.member_posts enable row level security;
alter table public.line_post_sends enable row level security;
revoke all on public.rewards, public.reward_redemptions, public.member_saved_codes, public.member_code_tries,
  public.member_posts, public.line_post_sends from anon, authenticated;

create policy "manage rewards" on public.rewards for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage'))) with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "manage posts" on public.member_posts for all to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage'))) with check (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
create policy "read redemptions" on public.reward_redemptions for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('promo.manage')));
grant select, delete, insert (tenant_id, promotion_id, points, stock, active), update (points, stock, active) on public.rewards to authenticated;
grant select, delete, insert (tenant_id, kind, title, body, menu_item_id, ends_at, active), update (kind, title, body, menu_item_id, ends_at, active)
  on public.member_posts to authenticated;
grant select on public.reward_redemptions to authenticated;

-- -----------------------------------------------------------------------------
-- Bookings of a member
-- -----------------------------------------------------------------------------
alter table public.reservations add column customer_id uuid,
  add foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete set null (customer_id);
create index on public.reservations (customer_id);

-- Erasing a member also clears their details from bookings that are over.
create or replace function app.forget_member_bookings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.reservations set name = null, phone = null, note = null
   where customer_id = old.id and (status <> 'booked' or starts_at < now());
  return old;
end $$;
create trigger forget_bookings before delete on public.customers for each row execute function app.forget_member_bookings();

-- As before; after 90 days a booking is no longer tied to a member either.
create or replace function public.purge_reservations() returns int
language sql security definer set search_path = '' as $$
  with gone as (
    update public.reservations set name = null, phone = null, note = null, customer_id = null
     where starts_at < now() - interval '90 days' and (name is not null or phone is not null or note is not null or customer_id is not null)
    returning 1)
  select count(*)::int from gone
$$;

-- -----------------------------------------------------------------------------
-- The wallet, as staff and the member see it: as in 0043, plus saved codes.
-- -----------------------------------------------------------------------------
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
      select c.code, p.name, p.kind, p.value, p.max_discount, p.min_subtotal, p.ends_at, s.created_at, false
        from public.member_saved_codes s join public.promotion_codes c on c.id = s.code_id and c.customer_id is null
        join public.promotions p on p.id = c.promotion_id and p.active and (p.ends_at is null or p.ends_at > now())
       where s.customer_id = p_customer and app.promo_used_up(p, c) is null
         and (p.per_customer_limit is null
              or (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id and r.customer_id = p_customer) < p.per_customer_limit)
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

-- Everything on the member's page besides line_member_home.
create or replace function public.line_member_area(p_tenant uuid, p_line_user_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
begin
  return jsonb_build_object(
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'points', l.delta, 'kind', l.kind,
                                 -- A staff member's note on an adjustment is for the shop, not shown here.
                                 'note', case when l.kind <> 'adjust' then l.note end) order by l.created_at desc)
        from (select * from public.points_ledger where customer_id = c.id order by created_at desc limit 30) l), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'points', r.points, 'left', r.stock) order by r.points, p.name)
        from public.rewards r join public.promotions p on p.id = r.promotion_id
       where r.tenant_id = c.tenant_id and r.active and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'promotion', p.name, 'description', p.description, 'kind', p.kind,
                                 'value', p.value, 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'saved', exists (select 1 from public.member_saved_codes s where s.customer_id = c.id and s.code_id = x.id))
                                 order by p.ends_at nulls last, p.created_at desc)
        from public.promotions p
        join lateral (select k.id, k.code from public.promotion_codes k
                       where k.promotion_id = p.id and k.customer_id is null and app.promo_used_up(p, k) is null
                       order by k.created_at limit 1) x on true
       where p.tenant_id = c.tenant_id and p.show_to_members and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.title, 'body', x.body, 'at', x.created_at,
                                 'endsAt', x.ends_at, 'imagePath', m.image_path, 'price', m.price) order by x.created_at desc)
        from (select * from public.member_posts where tenant_id = c.tenant_id and active and (ends_at is null or ends_at > now())
               order by created_at desc limit 30) x
        left join public.menu_items m on m.id = x.menu_item_id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'branch', b.name, 'startsAt', r.starts_at, 'party', r.party) order by r.starts_at)
        from public.reservations r join public.branches b on b.id = r.branch_id
       where r.customer_id = c.id and r.status = 'booked' and r.starts_at > now()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b join public.reservation_settings s on s.branch_id = b.id and s.enabled
       where b.tenant_id = c.tenant_id and b.active), '[]'::jsonb));
end $$;

-- Swap points for a coupon. p_request comes from the phone.
create or replace function public.line_redeem_reward(p_tenant uuid, p_line_user_id text, p_reward uuid, p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c      public.customers := app.line_customer(p_tenant, p_line_user_id);
  r      public.rewards;
  p      public.promotions;
  v_code text;
  v_id   uuid;
begin
  select * into c from public.customers where id = c.id for update;  -- one swap at a time per member
  if exists (select 1 from public.reward_redemptions where id = p_request and customer_id = c.id) then return; end if;
  select * into r from public.rewards where id = p_reward and tenant_id = p_tenant and active for update;
  if not found then raise exception 'ของรางวัลนี้ไม่มีแล้ว' using errcode = 'P0001'; end if;
  select * into p from public.promotions where id = r.promotion_id;
  if not p.active or p.starts_at > now() or p.ends_at <= now() then
    raise exception 'ของรางวัลนี้หมดเวลาแล้ว' using errcode = 'P0001';
  end if;
  if r.stock = 0 then raise exception 'ของรางวัลนี้หมดแล้ว' using errcode = 'P0001'; end if;
  if c.points < r.points then
    raise exception 'แต้มไม่พอ ต้องใช้ % แต้ม', r.points using errcode = 'P0001';
  end if;
  loop
    v_code := 'C' || app.random_code(7);
    exit when not exists (select 1 from public.promotion_codes where tenant_id = p_tenant and code = v_code);
  end loop;
  insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
  values (p_tenant, p.id, v_code, c.id, 1, 'reward') returning id into v_id;
  insert into public.reward_redemptions (id, tenant_id, customer_id, promotion_id, code_id, points)
  values (p_request, p_tenant, c.id, p.id, v_id, r.points);
  insert into public.points_ledger (tenant_id, customer_id, delta, kind, note) values (p_tenant, c.id, -r.points, 'redeem', left('แลก ' || p.name, 200));
  update public.customers set points = points - r.points where id = c.id;
  update public.rewards set stock = stock - 1 where id = r.id and stock is not null;
end $$;

-- Keep a code: a public one is remembered, a coupon nobody owns becomes theirs.
-- Null when kept, else why not (returned, not raised, so wrong tries are counted).
create or replace function public.line_save_code(p_tenant uuid, p_line_user_id text, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c       public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_tries public.member_code_tries;
  k       public.promotion_codes;
  p       public.promotions;
  problem text;
begin
  if v_code ~ '^REF' then return 'โค้ดนี้เป็นโค้ดชวนเพื่อน เปิดจากลิงก์ที่เพื่อนส่งให้'; end if;
  insert into public.member_code_tries (customer_id, tenant_id) values (c.id, p_tenant) on conflict (customer_id) do nothing;
  select * into v_tries from public.member_code_tries where customer_id = c.id for update;
  if v_tries.since < now() - interval '1 hour' then
    update public.member_code_tries set bad_tries = 0, since = now() where customer_id = c.id;
    v_tries.bad_tries := 0;
  end if;
  if v_tries.bad_tries >= 10 then return 'ลองโค้ดผิดหลายครั้งแล้ว รออีกสักพักแล้วลองใหม่'; end if;

  select * into k from public.promotion_codes
   where tenant_id = p_tenant and code = v_code and (customer_id is null or customer_id = c.id) for update;
  if found then
    if k.customer_id = c.id then return null; end if;
    select * into p from public.promotions where id = k.promotion_id and audience in ('code', 'coupon');
  end if;
  if p.id is null then
    update public.member_code_tries set bad_tries = bad_tries + 1 where customer_id = c.id;
    return 'ไม่พบโค้ดนี้';
  end if;
  -- Any branch of the promotion will do here; the counter checks the branch.
  problem := coalesce(app.promo_closed(p, (select branch_id from public.promotion_branches where promotion_id = p.id limit 1)), app.promo_used_up(p, k));
  if problem is not null then return problem; end if;
  if p.audience = 'coupon' then
    update public.promotion_codes set customer_id = c.id where id = k.id;
  else
    insert into public.member_saved_codes (customer_id, code_id, tenant_id) values (c.id, k.id, p_tenant) on conflict do nothing;
  end if;
  return null;
end $$;

-- A booking just made on the booking page becomes the member's: its token proves it is theirs.
create or replace function public.line_attach_booking(p_tenant uuid, p_line_user_id text, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
begin
  update public.reservations r set customer_id = c.id
    from public.reservation_links l
   where l.token = p_token and l.reservation_id = r.id and r.tenant_id = p_tenant and r.customer_id is null;
end $$;

create or replace function public.line_cancel_booking(p_tenant uuid, p_line_user_id text, p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c       public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_token uuid;
begin
  select l.token into v_token from public.reservations r join public.reservation_links l on l.reservation_id = r.id
   where r.id = p_booking and r.customer_id = c.id;
  if not found then raise exception 'ไม่พบการจองนี้' using errcode = 'PT404'; end if;
  perform public.cancel_reservation_by_token(v_token);
end $$;

-- -----------------------------------------------------------------------------
-- News as LINE messages (promo.manage), as coupons are sent in 0043
-- -----------------------------------------------------------------------------
create or replace function app.own_member_post(p_post uuid) returns public.member_posts
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.member_posts;
begin
  select * into p from public.member_posts where id = p_post and tenant_id in (select app.my_brand_tenant_ids('promo.manage'));
  if not found then raise exception 'ไม่พบประกาศ' using errcode = 'PT404'; end if;
  return p;
end $$;

create or replace function app.line_post_audience(p public.member_posts) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select cu.id from public.customers cu
   where cu.tenant_id = p.tenant_id and cu.line_user_id is not null and cu.marketing_consent_at is not null
     and not exists (select 1 from public.line_post_sends s where s.post_id = p.id and s.customer_id = cu.id)
$$;

create or replace function public.line_post_status(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.member_posts := app.own_member_post(p_post);
begin
  return (select jsonb_build_object(
      'connected', exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null),
      'eligible', (select count(*) from app.line_post_audience(p)),
      'waiting', count(*) filter (where status in ('queued', 'sending')), 'sent', count(*) filter (where status = 'sent'),
      'failed', count(*) filter (where status = 'failed'), 'skipped', count(*) filter (where status = 'skipped'), 'lastSentAt', max(sent_at))
    from public.line_post_sends where post_id = p.id);
end $$;

create or replace function public.queue_line_post(p_post uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  p public.member_posts := app.own_member_post(p_post);
  n int;
begin
  if not p.active or p.ends_at <= now() then raise exception 'ประกาศนี้ปิดหรือหมดเวลาแล้ว' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null) then
    raise exception 'เชื่อม LINE Messaging API ก่อนส่ง' using errcode = 'P0001';
  end if;
  insert into public.line_post_sends (tenant_id, post_id, customer_id)
  select p.tenant_id, p.id, a from app.line_post_audience(p) a on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.take_line_post(p_post uuid, p_limit int, p_retry_failed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p     public.member_posts := app.own_member_post(p_post);
  batch jsonb;
begin
  if p_retry_failed then
    -- A new id: LINE would not take a changed or refused message under the old retry key.
    update public.line_post_sends set status = 'queued', id = gen_random_uuid(), error = null, first_try_at = null
     where post_id = p.id and status = 'failed';
  end if;
  update public.line_post_sends s set status = 'skipped' from public.customers cu
   where s.post_id = p.id and s.status = 'queued' and cu.id = s.customer_id and (cu.marketing_consent_at is null or cu.line_user_id is null);
  update public.line_post_sends set status = 'failed', error = 'unknown'
   where post_id = p.id and status = 'sending' and taken_at < now() - interval '2 minutes' and first_try_at < now() - interval '23 hours';
  with picked as (
    select s.id from public.line_post_sends s
     where s.post_id = p.id and (s.status = 'queued' or (s.status = 'sending' and s.taken_at < now() - interval '2 minutes'))
     order by s.created_at, s.id limit least(greatest(coalesce(p_limit, 50), 1), 100) for update skip locked),
  taken as (
    update public.line_post_sends s set status = 'sending', taken_at = now(), first_try_at = coalesce(s.first_try_at, now())
      from picked where picked.id = s.id returning s.id, s.customer_id)
  select jsonb_build_object('tenantId', p.tenant_id, 'kind', p.kind, 'title', p.title, 'body', p.body,
             'sends', coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'to', cu.line_user_id)), '[]'::jsonb))
    into batch from taken t join public.customers cu on cu.id = t.customer_id;
  return batch;
end $$;

create or replace function public.finish_line_post(p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.line_post_sends s
     set status = r.status, error = left(r.error, 100), sent_at = case when r.status = 'sent' then now() end
    from jsonb_to_recordset(p_results) as r(id uuid, status text, error text)
   where s.id = r.id and s.status = 'sending' and r.status in ('sent', 'failed', 'queued')
$$;

-- -----------------------------------------------------------------------------
-- A member's copy of their data: as before, plus what this file adds.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.export_member(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.customers := app.member_for_request(p_customer);
  v jsonb;
begin
  v := jsonb_build_object(
    'exportedAt', now(),
    'shop', (select jsonb_build_object('name', t.name, 'legalName', t.legal_name) from public.tenants t where t.id = c.tenant_id),
    'member', jsonb_build_object(
      'id', c.id, 'name', c.display_name, 'phone', c.phone,
      'lineLinked', c.line_user_id is not null, 'pictureUrl', c.picture_url,
      'points', c.points, 'firstSeenAt', c.first_seen_at, 'lastSeenAt', c.last_seen_at,
      'importedFrom', c.imported_from),
    'consent', jsonb_build_object(
      'privacyNoticeVersion', c.privacy_notice_version, 'privacyConsentedAt', c.privacy_consented_at,
      'marketingConsentAt', c.marketing_consent_at),
    'pointsLedger', coalesce((
      select jsonb_agg(jsonb_build_object('at', l.created_at, 'kind', l.kind, 'points', l.delta,
                                          'note', l.note, 'billId', l.bill_id) order by l.created_at)
        from public.points_ledger l where l.customer_id = c.id), '[]'::jsonb),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'branch', br.name, 'status', b.status,
                                          'openedAt', b.opened_at, 'closedAt', b.closed_at, 'total', b.total,
                                          'pointsRedeemed', b.points_redeemed, 'pointsEarned', b.points_earned)
                       order by b.opened_at)
        from public.bills b join public.branches br on br.id = b.branch_id
       where b.customer_id = c.id and b.tenant_id = c.tenant_id), '[]'::jsonb));
  v := v || jsonb_build_object(
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('at', r.created_at, 'reward', p.name, 'points', r.points) order by r.created_at)
        from public.reward_redemptions r join public.promotions p on p.id = r.promotion_id where r.customer_id = c.id), '[]'::jsonb),
    'savedCodes', coalesce((select jsonb_agg(jsonb_build_object('at', s.created_at, 'code', pc.code) order by s.created_at)
        from public.member_saved_codes s join public.promotion_codes pc on pc.id = s.code_id where s.customer_id = c.id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('startsAt', r.starts_at, 'party', r.party, 'status', r.status, 'name', r.name,
                                                              'phone', r.phone, 'note', r.note) order by r.starts_at)
        from public.reservations r where r.customer_id = c.id), '[]'::jsonb),
    'newsReceived', coalesce((select jsonb_agg(jsonb_build_object('at', s.sent_at, 'title', p.title) order by s.sent_at)
        from public.line_post_sends s join public.member_posts p on p.id = s.post_id where s.customer_id = c.id and s.status = 'sent'), '[]'::jsonb));
  perform app.log_member_request(c, 'member_export',
    jsonb_build_object('bills', jsonb_array_length(v -> 'bills'), 'ledgerRows', jsonb_array_length(v -> 'pointsLedger')));
  return v;
end $function$;

revoke execute on function app.reward_is_coupon, app.forget_member_bookings, app.own_member_post, app.line_post_audience from public, anon, authenticated;
revoke execute on function public.line_post_status, public.queue_line_post, public.take_line_post from public, anon;
grant execute on function public.line_post_status, public.queue_line_post, public.take_line_post to authenticated;
revoke execute on function public.line_member_area, public.line_redeem_reward, public.line_save_code, public.line_attach_booking,
  public.line_cancel_booking, public.finish_line_post from public, anon, authenticated;
grant execute on function public.line_member_area, public.line_redeem_reward, public.line_save_code, public.line_attach_booking,
  public.line_cancel_booking, public.finish_line_post to service_role;
