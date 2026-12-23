-- The shop's own look on its customer pages (cover, promotion pictures), and what members
-- choose to tell the shop about themselves (birthday, gender, email).
-- Customers already belong to one shop: the same person at two shops is two rows that
-- neither shop can connect. The profile follows the same rule.

alter table public.tenants
  add column cover_path text,
  add constraint tenants_cover_path_check check (cover_path ~ ('^' || id::text || '/cover/[A-Za-z0-9._-]{1,80}$'));
grant update (cover_path) on public.tenants to authenticated;  -- which shop: "owner edits tenant"
alter table public.promotions
  add column image_path text,
  add constraint promotions_image_path_check check (image_path ~ ('^' || tenant_id::text || '/promotions/[A-Za-z0-9._-]{1,80}$'));

-- A table of its own, not columns on customers: cashiers and waiters may read customers
-- (to find a member at the counter) and have no use for these.
create table public.customer_profiles (
  customer_id uuid primary key,
  tenant_id   uuid not null,
  birthday    date check (birthday >= date '1900-01-01'),
  gender      text check (gender in ('female', 'male', 'other')),
  email       text check (length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  updated_at  timestamptz not null default now(),
  foreign key (customer_id, tenant_id) references public.customers (id, tenant_id) on delete cascade,
  constraint customer_profiles_not_empty check (num_nonnulls(birthday, gender, email) > 0)
);
create index customer_profiles_tenant_id_idx on public.customer_profiles (tenant_id);
alter table public.customer_profiles enable row level security;
revoke all on public.customer_profiles from anon, authenticated;
grant select on public.customer_profiles to authenticated;
grant all on public.customer_profiles to service_role;
create policy "read profiles" on public.customer_profiles for select to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('member.manage')));

/** A member fills in, changes or clears their own profile. Everything is optional.
    Records the notice they were shown, because it covers more than the one at sign-up. */
create function public.line_set_profile(p_tenant uuid, p_line_user_id text, p_privacy_version text,
                                        p_birthday date, p_gender text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
  v_version text := app.privacy_version(p_privacy_version);
  v_email   text := nullif(lower(trim(p_email)), '');
begin
  if p_birthday > (now() at time zone 'Asia/Bangkok')::date then
    raise exception 'วันเกิดต้องไม่เกินวันนี้' using errcode = 'P0001';
  end if;
  if num_nonnulls(p_birthday, p_gender, v_email) = 0 then
    delete from public.customer_profiles where customer_id = c.id;
    return;
  end if;
  insert into public.customer_profiles (customer_id, tenant_id, birthday, gender, email)
  values (c.id, c.tenant_id, p_birthday, p_gender, v_email)
  on conflict (customer_id) do update
    set birthday = excluded.birthday, gender = excluded.gender, email = excluded.email, updated_at = now();
  update public.customers set privacy_notice_version = v_version, privacy_consented_at = now()
   where id = c.id and privacy_notice_version is distinct from v_version;
end $$;
revoke all on function public.line_set_profile(uuid, text, text, date, text, text) from public, anon, authenticated;
grant execute on function public.line_set_profile(uuid, text, text, date, text, text) to service_role;

/** The shop's customers, latest visit first. Runs as the caller: row security decides which
    customers, and whether the profile is visible (a filter on it finds nobody otherwise). */
create function public.list_members(p_tenant uuid, p_search text default null, p_birth_month int default null,
                                    p_gender text default null, p_marketing boolean default null,
                                    p_page int default 1, p_size int default 30)
returns jsonb language sql stable set search_path = '' as $$
  with q as (select replace(replace(replace(nullif(trim(p_search), ''), '\', '\\'), '%', '\%'), '_', '\_') as text,
                    nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits,
                    least(greatest(coalesce(p_size, 30), 1), 100) as size,
                    greatest(coalesce(p_page, 1), 1) as page),
  hit as (
    select c.*, f.birthday, f.gender, f.email
      from public.customers c
      left join public.customer_profiles f on f.customer_id = c.id
      cross join q
     where c.tenant_id = p_tenant
       and (q.text is null or c.display_name ilike '%' || q.text || '%'
            or (length(q.digits) >= 3 and c.phone like '%' || q.digits || '%'))
       and (p_birth_month is null or extract(month from f.birthday) = p_birth_month)
       and (p_gender is null or f.gender = p_gender)
       and (p_marketing is null or (c.marketing_consent_at is not null) = p_marketing)),
  shown as (select h.* from hit h order by h.last_seen_at desc, h.id
             limit (select size from q) offset (select (page - 1) * size from q))
  select jsonb_build_object(
    'total', (select count(*) from hit),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'displayName', s.display_name, 'pictureUrl', s.picture_url, 'viaLine', s.line_user_id is not null,
        'phone', s.phone, 'points', s.points, 'firstSeenAt', s.first_seen_at, 'lastSeenAt', s.last_seen_at,
        'privacyConsentedAt', s.privacy_consented_at, 'marketingConsentAt', s.marketing_consent_at,
        'birthday', s.birthday, 'gender', s.gender, 'email', s.email) order by s.last_seen_at desc, s.id) from shown s), '[]'::jsonb))
$$;
revoke all on function public.list_members(uuid, text, int, text, boolean, int, int) from public, anon;
grant execute on function public.list_members(uuid, text, int, text, boolean, int, int) to authenticated;

/** How many members a shop has. A member agreed to be one, or came over from the previous
    POS; someone who only opened the LINE page is not counted. */
create function public.member_overview(p_tenant uuid, p_days int default 7)
returns jsonb language sql stable set search_path = '' as $$
  with span as (select app.day_start('Asia/Bangkok') - make_interval(days => least(greatest(p_days, 1), 90) - 1) as since,
                       least(greatest(p_days, 1), 90) as days),
  m as (select c.* from public.customers c
         where c.tenant_id = p_tenant and (c.privacy_consented_at is not null or c.imported_from is not null))
  select jsonb_build_object(
    'days', (select days from span),
    'members', (select count(*) from m),
    'notMembers', (select count(*) from public.customers c where c.tenant_id = p_tenant) - (select count(*) from m),
    'joined', (select count(*) from m, span where m.first_seen_at >= span.since),
    'joinedBefore', (select count(*) from m, span where m.first_seen_at < span.since and m.first_seen_at >= span.since - make_interval(days => span.days)),
    'onLine', (select count(*) from m where line_user_id is not null),
    'marketing', (select count(*) from m where marketing_consent_at is not null),
    -- Null for those who may not see birthdays.
    'birthdays', case when p_tenant in (select app.my_brand_tenant_ids('member.manage')) then (
      select count(*) from m join public.customer_profiles f on f.customer_id = m.id
       where extract(month from f.birthday) = extract(month from now() at time zone 'Asia/Bangkok')) end)
$$;
revoke all on function public.member_overview(uuid, int) from public, anon;
grant execute on function public.member_overview(uuid, int) to authenticated;

-- What customers see: the same functions as before, plus the pictures and the profile.
create or replace function public.liff_shop(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('name', t.name, 'legalName', t.legal_name, 'slug', t.slug, 'theme', t.theme,
           'logoPath', t.logo_path, 'coverPath', t.cover_path, 'liffId', l.liff_id,
           'invite', (select jsonb_build_object('promotion', p.name, 'kind', p.kind, 'value', p.value,
                                                'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal)
                        from public.referral_programs r join public.promotions p on p.id = r.friend_promotion_id
                       where r.tenant_id = t.id and r.enabled and p.active
                         and (p.starts_at is null or p.starts_at <= now()) and (p.ends_at is null or p.ends_at > now())))
    from public.tenants t join public.line_settings l on l.tenant_id = t.id
   where t.id = p_tenant and t.status in ('trial', 'active')
     and l.liff_id is not null and t.line_login_channel_id is not null
$function$;

create or replace function public.qr_menu(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c record;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', tn.name, 'theme', tn.theme,
                                        'logoPath', tn.logo_path, 'coverPath', tn.cover_path) from public.tenants tn where tn.id = c.tenant_id),
    'branch', (select jsonb_build_object('name', b.name, 'theme', b.theme) from public.branches b where b.id = c.branch_id),
    'table', c.table_label,
    'orderingOpen', c.qr_enabled and coalesce(c.session_status = 'open', false),
    'session', case when c.session_id is null then null else (
      select jsonb_build_object(
        'label', s.label, 'dueAt', s.due_at,
        'buffet', case when s.buffet_package_id is null then null else jsonb_build_object(
          'name', p.name,
          'round', app.buffet_round(s.id, now()),
          'includedItemIds', (select coalesce(jsonb_agg(bpi.menu_item_id), '[]')
                                from public.buffet_package_items bpi where bpi.package_id = p.id)) end)
        from public.table_sessions s left join public.buffet_packages p on p.id = s.buffet_package_id
       where s.id = c.session_id) end,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', mc.id, 'name', mc.name) order by mc.sort, mc.name)
        from public.menu_categories mc where mc.tenant_id = c.tenant_id and mc.active), '[]'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name,
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url, 'imagePath', m.image_path,
               'stationKey', m.station_key,
               'modifierGroupIds', (select coalesce(jsonb_agg(l.group_id order by l.sort), '[]')
                                      from public.menu_item_modifier_groups l
                                      join public.modifier_groups g on g.id = l.group_id and g.active
                                     where l.menu_item_id = m.menu_item_id)) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.available), '[]'),
    -- Kept apart from what can be ordered: the page lists them as sold out.
    'soldOutItems', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menuItemId', m.menu_item_id, 'categoryId', m.category_id, 'name', m.name,
               'description', m.description, 'price', m.price, 'imageUrl', m.image_url, 'imagePath', m.image_path,
               'stationKey', m.station_key, 'modifierGroupIds', '[]'::jsonb) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.sold_out), '[]'),
    'modifierGroups', app.modifier_groups_json(c.tenant_id)
  );
end $function$;

create or replace function app.member_area(p_tenant uuid, p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return jsonb_build_object(
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'points', l.delta, 'kind', l.kind,
                                 -- A staff member's note on an adjustment is for the shop, not shown here.
                                 'note', case when l.kind <> 'adjust' then l.note end) order by l.created_at desc)
        from (select * from public.points_ledger where customer_id = p_customer order by created_at desc limit 30) l), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'points', r.points, 'left', r.stock, 'imagePath', p.image_path) order by r.points, p.name)
        from public.rewards r join public.promotions p on p.id = r.promotion_id
       where r.tenant_id = p_tenant and r.active and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'promotion', p.name, 'description', p.description, 'kind', p.kind,
                                 'value', p.value, 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'imagePath', p.image_path, 'saved', exists (select 1 from public.member_saved_codes s where s.customer_id = p_customer and s.code_id = x.id))
                                 order by p.ends_at nulls last, p.created_at desc)
        from public.promotions p
        join lateral (select k.id, k.code from public.promotion_codes k
                       where k.promotion_id = p.id and k.customer_id is null and app.promo_used_up(p, k) is null
                       order by k.created_at limit 1) x on true
       where p.tenant_id = p_tenant and p.show_to_members and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.title, 'body', x.body, 'at', x.created_at,
                                 'endsAt', x.ends_at, 'imagePath', m.image_path, 'price', m.price) order by x.created_at desc)
        from (select * from public.member_posts where tenant_id = p_tenant and active and (ends_at is null or ends_at > now())
               order by created_at desc limit 30) x
        left join public.menu_items m on m.id = x.menu_item_id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'branch', b.name, 'startsAt', r.starts_at, 'party', r.party) order by r.starts_at)
        from public.reservations r join public.branches b on b.id = r.branch_id
       where r.customer_id = p_customer and r.status = 'booked' and r.starts_at > now()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b join public.reservation_settings s on s.branch_id = b.id and s.enabled
       where b.tenant_id = p_tenant and b.active), '[]'::jsonb));
end $function$;

create or replace function public.line_member_home(p_tenant uuid, p_line_user_id text)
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
  return jsonb_build_object(
    'name', c.display_name, 'points', c.points, 'hasPhone', c.phone is not null,
    'marketing', c.marketing_consent_at is not null,
    'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email)
                  from public.customer_profiles f where f.customer_id = c.id),
    'referralCode', case when exists (select 1 from public.referral_programs where tenant_id = p_tenant and enabled)
                         then app.referral_code_of(c.id) end,
    'coupons', app.coupons_of(c.id));
end $function$;

create or replace function public.export_member(p_customer uuid)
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
      'importedFrom', c.imported_from,
      'profile', (select jsonb_build_object('birthday', f.birthday, 'gender', f.gender, 'email', f.email, 'updatedAt', f.updated_at)
                    from public.customer_profiles f where f.customer_id = c.id)),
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
