-- News to members by email. Agreeing to news on LINE is not agreeing to email: this consent is its own,
-- off until the member turns it on, and counts only once the link sent to that address was pressed.
-- The address itself stays in customer_profiles. Tokens never reach the database: only their SHA-256.

/** How an address is compared without storing it again. The server hashes the same way. */
create function app.email_hash(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex')
$$;

-- A row: the member asked for news by email. `confirmed_at`: they pressed the link; only then is anything sent.
create table public.member_email_consents (
  customer_id        uuid primary key,
  tenant_id          uuid not null,
  privacy_version    text not null,
  consent_at         timestamptz not null default now(),
  confirm_hash       text not null unique check (confirm_hash ~ '^[0-9a-f]{64}$'),
  confirm_sent_at    timestamptz not null default now(),
  confirm_expires_at timestamptz not null,
  confirmed_at       timestamptz,
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.member_email_consents (tenant_id);

-- The "stop" links in emails. Kept while the member is one, so the link in an old email still works;
-- it stops only the address that email went to.
create table public.member_email_links (
  token_hash   text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  tenant_id    uuid not null,
  customer_id  uuid not null,
  address_hash text not null,
  created_at   timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.member_email_links (customer_id);

-- Addresses that bounced for good or reported spam. For every shop: they all send from one domain,
-- and its good name is shared. Holds no address, only its hash.
create table public.email_stops (
  address_hash text primary key check (address_hash ~ '^[0-9a-f]{64}$'),
  reason       text not null check (reason in ('bounce', 'complaint')),
  created_at   timestamptz not null default now()
);

create table public.email_post_sends (
  -- Also the provider's idempotency key.
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  post_id      uuid not null,
  customer_id  uuid not null,
  status       text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped', 'bounced')),
  error        text,
  created_at   timestamptz not null default now(),
  first_try_at timestamptz,
  taken_at     timestamptz,
  sent_at      timestamptz,
  unique (post_id, customer_id),
  foreign key (post_id, tenant_id) references public.member_posts (id, tenant_id) on delete cascade,
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade
);
create index on public.email_post_sends (post_id, status);
create index on public.email_post_sends (customer_id);

-- Nobody reads or writes these directly: only the functions below.
alter table public.member_email_consents enable row level security;
alter table public.member_email_links enable row level security;
alter table public.email_stops enable row level security;
alter table public.email_post_sends enable row level security;
revoke all on public.member_email_consents, public.member_email_links, public.email_stops, public.email_post_sends from anon, authenticated;

/** Consent belongs to the address it was given for: another address, or none, starts over. */
create function app.email_consent_follows_address() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.member_email_consents where customer_id = old.customer_id;
  elsif new.email is distinct from old.email then
    delete from public.member_email_consents where customer_id = new.customer_id;
  end if;
  return null;
end $$;
create trigger email_consent_follows_address after update or delete on public.customer_profiles
  for each row execute function app.email_consent_follows_address();

/** Members of a shop who may be sent news by email now. The one rule for every send. */
create function app.email_subscribers(p_tenant uuid) returns table (customer_id uuid, email text)
language sql stable security definer set search_path = '' as $$
  select f.customer_id, f.email
    from public.member_email_consents e
    join public.customer_profiles f on f.customer_id = e.customer_id
   where e.tenant_id = p_tenant and e.confirmed_at is not null and f.email is not null
     and not exists (select 1 from public.email_stops x where x.address_hash = app.email_hash(f.email))
$$;

/** off | pending (link sent, not pressed) | on | stopped (this address can't be sent to). */
create function app.email_news_state(p_customer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when exists (select 1 from public.email_stops x where x.address_hash = app.email_hash(f.email)) then 'stopped'
                when e.confirmed_at is not null then 'on'
                when e.confirm_expires_at > now() then 'pending' else 'off' end
      from public.customer_profiles f left join public.member_email_consents e on e.customer_id = f.customer_id
     where f.customer_id = p_customer and f.email is not null), 'off')
$$;

-- -----------------------------------------------------------------------------
-- The member (service role, after LINE has verified who they are)
-- -----------------------------------------------------------------------------

/** Ask for news by email: answers where to send the confirmation link whose hash this is, or null when
    it is on already. Asking again replaces the link before. */
create function public.line_email_news_on(p_tenant uuid, p_line_user_id text, p_privacy_version text, p_confirm_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c         public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_version text := app.privacy_version(p_privacy_version);
  v_email   text;
  v_state   text;
begin
  perform 1 from public.customers where id = c.id for update; -- two taps: one email
  select email into v_email from public.customer_profiles where customer_id = c.id;
  if v_email is null then raise exception 'ใส่อีเมลในข้อมูลของฉันก่อน' using errcode = 'P0001'; end if;
  v_state := app.email_news_state(c.id);
  if v_state = 'on' then return null; end if;
  if v_state = 'stopped' then raise exception 'ส่งไปที่อีเมลนี้ไม่ได้ ใช้อีเมลอื่น' using errcode = 'P0001'; end if;
  if exists (select 1 from public.member_email_consents where customer_id = c.id and confirm_sent_at > now() - interval '1 minute') then
    raise exception 'เพิ่งส่งลิงก์ไป รอ 1 นาทีแล้วลองอีกครั้ง' using errcode = 'P0001';
  end if;
  insert into public.member_email_consents (customer_id, tenant_id, privacy_version, confirm_hash, confirm_expires_at)
  values (c.id, c.tenant_id, v_version, p_confirm_hash, now() + interval '24 hours')
  on conflict (customer_id) do update
    set privacy_version = excluded.privacy_version, consent_at = now(), confirm_hash = excluded.confirm_hash,
        confirm_sent_at = now(), confirm_expires_at = excluded.confirm_expires_at;
  update public.customers set privacy_notice_version = v_version, privacy_consented_at = now()
   where id = c.id and privacy_notice_version is distinct from v_version;
  return jsonb_build_object('customerId', c.id, 'email', v_email);
end $$;

create function public.line_email_news_off(p_tenant uuid, p_line_user_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
begin
  delete from public.member_email_consents where customer_id = c.id;
end $$;

-- -----------------------------------------------------------------------------
-- Links in emails (service role; whoever holds the link, no sign-in)
-- -----------------------------------------------------------------------------

/** What a link is for, to show before the button: the shop's name, null for a link that is not (or no longer) ours. */
create function public.email_link_shop(p_hash text) returns text
language sql stable security definer set search_path = '' as $$
  select t.name from public.tenants t where t.id = coalesce(
    (select tenant_id from public.member_email_consents where confirm_hash = p_hash and confirm_expires_at > now()),
    (select tenant_id from public.member_email_links where token_hash = p_hash))
$$;

/** Pressed twice is still confirmed. False: expired, replaced by a newer link, or withdrawn. */
create function public.confirm_member_email(p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.member_email_consents set confirmed_at = coalesce(confirmed_at, now())
   where confirm_hash = p_hash and confirm_expires_at > now();
  return found;
end $$;

/** Stop news by email. Says nothing about whether the link was known. */
create function public.unsubscribe_member_email(p_hash text) returns void
language sql security definer set search_path = '' as $$
  delete from public.member_email_consents e
   using public.member_email_links l join public.customer_profiles f on f.customer_id = l.customer_id
   where l.token_hash = p_hash and e.customer_id = l.customer_id and app.email_hash(f.email) = l.address_hash
$$;

/** Stored before the email leaves, so its link works the moment it arrives. [{hash, customerId, addressHash}] */
create function public.save_email_links(p_links jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.member_email_links (token_hash, tenant_id, customer_id, address_hash)
  select r.hash, c.tenant_id, c.id, r."addressHash"
    from jsonb_to_recordset(p_links) as r(hash text, "customerId" uuid, "addressHash" text)
    join public.customers c on c.id = r."customerId"
  on conflict do nothing
$$;

/** The provider says an address can't or won't be sent to: never again, for any shop. */
create function public.stop_email(p_address_hashes text[], p_reason text, p_send uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.email_stops (address_hash, reason) select distinct unnest(p_address_hashes), p_reason on conflict do nothing;
  if p_reason = 'bounce' then
    update public.email_post_sends set status = 'bounced', error = 'bounce' where id = p_send and status in ('sending', 'sent');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Sending a post (promo.manage on the brand). Same steps as LINE.
-- -----------------------------------------------------------------------------

create function app.email_post_audience(p public.member_posts) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.customer_id from app.email_subscribers(p.tenant_id) s
   where not exists (select 1 from public.email_post_sends x where x.post_id = p.id and x.customer_id = s.customer_id)
$$;

create function public.email_post_status(p_post uuid, p_segment jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.member_posts := app.own_member_post(p_post);
begin
  perform app.check_segment(p.tenant_id, p_segment);
  return (select jsonb_build_object(
      'eligible', (select count(*) from app.email_post_audience(p) a where app.in_segment(p.tenant_id, a, p_segment)),
      'waiting', count(*) filter (where status in ('queued', 'sending')), 'sent', count(*) filter (where status = 'sent'),
      'failed', count(*) filter (where status = 'failed'), 'skipped', count(*) filter (where status = 'skipped'),
      'bounced', count(*) filter (where status = 'bounced'), 'lastSentAt', max(sent_at))
    from public.email_post_sends where post_id = p.id);
end $$;

create function public.queue_email_post(p_post uuid, p_segment jsonb default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p public.member_posts := app.own_member_post(p_post);
  n int;
begin
  perform app.check_segment(p.tenant_id, p_segment);
  if not p.active or p.ends_at <= now() then raise exception 'ประกาศนี้ปิดหรือหมดเวลาแล้ว' using errcode = 'P0001'; end if;
  insert into public.email_post_sends (tenant_id, post_id, customer_id)
  select p.tenant_id, p.id, a from app.email_post_audience(p) a where app.in_segment(p.tenant_id, a, p_segment) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

/** The next sends to try. Holds no address: whoever may send promotions may not always read them. */
create function public.take_email_post(p_post uuid, p_limit int, p_retry_failed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p    public.member_posts := app.own_member_post(p_post);
  v_ids uuid[];
begin
  if p_retry_failed then
    -- Refused, so never delivered. A new id: the provider answers an old one with the old refusal.
    update public.email_post_sends set status = 'queued', id = gen_random_uuid(), error = null, first_try_at = null
     where post_id = p.id and status = 'failed';
  end if;
  -- Withdrawn, or the address stopped, since it was queued.
  update public.email_post_sends s set status = 'skipped'
   where s.post_id = p.id and s.status = 'queued' and s.customer_id not in (select customer_id from app.email_subscribers(p.tenant_id));
  -- The provider remembers an id for 24 hours. After that we can't tell whether it arrived, so it is not sent twice.
  update public.email_post_sends set status = 'skipped', error = 'unknown'
   where post_id = p.id and status = 'sending' and taken_at < now() - interval '2 minutes' and first_try_at < now() - interval '23 hours';
  with picked as (
    select s.id from public.email_post_sends s
     where s.post_id = p.id and (s.status = 'queued' or (s.status = 'sending' and s.taken_at < now() - interval '2 minutes'))
     order by s.created_at, s.id limit least(greatest(coalesce(p_limit, 24), 1), 100) for update skip locked),
  taken as (
    update public.email_post_sends s set status = 'sending', taken_at = now(), first_try_at = coalesce(s.first_try_at, now())
      from picked where picked.id = s.id returning s.id)
  select array_agg(id) into v_ids from taken;
  return jsonb_build_object('tenantId', p.tenant_id, 'kind', p.kind, 'title', p.title, 'body', p.body, 'sends', to_jsonb(coalesce(v_ids, '{}')));
end $$;

/** Who the taken sends go to, asked again right before sending (service role). A missing one has withdrawn. */
create function public.email_post_recipients(p_sends uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'customerId', s.customer_id, 'email', a.email)), '[]'::jsonb)
    from public.email_post_sends s
    join lateral app.email_subscribers(s.tenant_id) a on a.customer_id = s.customer_id
   where s.id = any (p_sends) and s.status = 'sending'
$$;

/** Results; a send left out (no answer from the provider) stays 'sending' and is tried again with the same id. */
create function public.finish_email_post(p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.email_post_sends s
     set status = r.status, error = left(r.error, 100), sent_at = case when r.status = 'sent' then now() end,
         first_try_at = case when r.status = 'queued' then null else s.first_try_at end -- refused before delivery: the id is unused
    from jsonb_to_recordset(p_results) as r(id uuid, status text, error text)
   where s.id = r.id and s.status = 'sending' and r.status in ('sent', 'failed', 'queued', 'skipped')
$$;

-- -----------------------------------------------------------------------------
-- The member page and a member's copy of their data: as before, plus email news.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.line_member_home(p_tenant uuid, p_line_user_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.customers;
begin
  select * into c from public.customers
   where tenant_id = p_tenant and line_user_id = p_line_user_id and privacy_consented_at is not null;
  if not found then return null; end if;
  perform app.give_birthday_coupon(c);
  return jsonb_build_object(
    'name', c.display_name, 'points', c.points, 'hasPhone', c.phone is not null,
    'marketing', c.marketing_consent_at is not null, 'emailNews', app.email_news_state(c.id),
    'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email)
                  from public.customer_profiles f where f.customer_id = c.id),
    'referralCode', case when exists (select 1 from public.referral_programs where tenant_id = p_tenant and enabled)
                         then app.referral_code_of(c.id) end,
    'coupons', app.coupons_of(c.id));
end $function$;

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
      'points', c.points, 'tier', (app.tier_of(c.tenant_id, c.id)).name, 'firstSeenAt', c.first_seen_at, 'lastSeenAt', c.last_seen_at,
      'importedFrom', c.imported_from,
      'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email, 'updatedAt', f.updated_at)
                    from public.customer_profiles f where f.customer_id = c.id)),
    'consent', jsonb_build_object(
      'privacyNoticeVersion', c.privacy_notice_version, 'privacyConsentedAt', c.privacy_consented_at,
      'marketingConsentAt', c.marketing_consent_at,
      'emailNews', (select jsonb_build_object('privacyNoticeVersion', m.privacy_version, 'consentAt', m.consent_at, 'confirmedAt', m.confirmed_at)
                      from public.member_email_consents m where m.customer_id = c.id)),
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
        from public.line_post_sends s join public.member_posts p on p.id = s.post_id where s.customer_id = c.id and s.status = 'sent'), '[]'::jsonb),
    'newsReceivedByEmail', coalesce((select jsonb_agg(jsonb_build_object('at', s.sent_at, 'title', p.title) order by s.sent_at)
        from public.email_post_sends s join public.member_posts p on p.id = s.post_id where s.customer_id = c.id and s.status = 'sent'), '[]'::jsonb));
  perform app.log_member_request(c, 'member_export',
    jsonb_build_object('bills', jsonb_array_length(v -> 'bills'), 'ledgerRows', jsonb_array_length(v -> 'pointsLedger')));
  return v;
end $function$;

revoke execute on function app.email_hash(text), app.email_consent_follows_address(), app.email_subscribers(uuid), app.email_news_state(uuid),
  app.email_post_audience(public.member_posts) from public, anon, authenticated;
revoke execute on function public.line_email_news_on(uuid, text, text, text), public.line_email_news_off(uuid, text), public.email_link_shop(text),
  public.confirm_member_email(text), public.unsubscribe_member_email(text), public.save_email_links(jsonb), public.stop_email(text[], text, uuid),
  public.email_post_recipients(uuid[]), public.finish_email_post(jsonb) from public, anon, authenticated;
grant execute on function public.line_email_news_on(uuid, text, text, text), public.line_email_news_off(uuid, text), public.email_link_shop(text),
  public.confirm_member_email(text), public.unsubscribe_member_email(text), public.save_email_links(jsonb), public.stop_email(text[], text, uuid),
  public.email_post_recipients(uuid[]), public.finish_email_post(jsonb) to service_role;
revoke execute on function public.email_post_status(uuid, jsonb), public.queue_email_post(uuid, jsonb), public.take_email_post(uuid, int, boolean) from public, anon;
grant execute on function public.email_post_status(uuid, jsonb), public.queue_email_post(uuid, jsonb), public.take_email_post(uuid, int, boolean) to authenticated;
