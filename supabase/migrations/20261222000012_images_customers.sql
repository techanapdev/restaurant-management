-- =============================================================================
-- Images: menu photos, staff photos, customers (with their LINE picture).
--
--  * menu-images (public bucket): <tenant>/<menu item>/<file>.webp — anyone may
--    view (the QR menu is public); only menu.write holders of that brand write.
--  * avatars (private bucket): <user>/<file>.webp — only the user writes; the
--    user and colleagues who may see their profile can read (signed URLs).
--  * Tables keep the storage path (image_path / avatar_path), not a URL, so the
--    data doesn't depend on which Supabase host serves it.
--  * customers.picture_url is LINE's own link, refreshed on each LINE login; only
--    LINE's image hosts are accepted. Customers are written only by the server
--    after it has verified the customer's LINE ID token.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('menu-images', 'menu-images', true,  2097152, array['image/webp', 'image/jpeg', 'image/png']),
  ('avatars',     'avatars',     false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- The n-th folder of a storage path as a uuid (null when it isn't one).
create or replace function app.path_uuid(p_name text, p_index int) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(p_name, '/', p_index) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', p_index)::uuid end
$$;

-- Storage needs SELECT as well as DELETE to remove a file (replacing a photo).
create policy "menu images: brand reads" on storage.objects for select to authenticated
  using (bucket_id = 'menu-images' and app.path_uuid(name, 1) in (select app.my_tenant_ids('menu.read')));
create policy "menu images: brand writes" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-images' and app.path_uuid(name, 1) in (select app.my_brand_tenant_ids('menu.write')));
create policy "menu images: brand updates" on storage.objects for update to authenticated
  using (bucket_id = 'menu-images' and app.path_uuid(name, 1) in (select app.my_brand_tenant_ids('menu.write')))
  with check (bucket_id = 'menu-images' and app.path_uuid(name, 1) in (select app.my_brand_tenant_ids('menu.write')));
create policy "menu images: brand deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'menu-images' and app.path_uuid(name, 1) in (select app.my_brand_tenant_ids('menu.write')));

create policy "avatars: own writes" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and app.path_uuid(name, 1) = (select auth.uid()));
create policy "avatars: own updates" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and app.path_uuid(name, 1) = (select auth.uid()))
  with check (bucket_id = 'avatars' and app.path_uuid(name, 1) = (select auth.uid()));
create policy "avatars: own deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and app.path_uuid(name, 1) = (select auth.uid()));
create policy "avatars: colleagues read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and app.path_uuid(name, 1) in (select app.visible_user_ids()));

-- Paths must sit in the owner's own folder.
alter table public.menu_items add column image_path text
  check (image_path ~ ('^' || tenant_id::text || '/' || id::text || '/[A-Za-z0-9._-]{1,80}$'));
alter table public.profiles add column avatar_path text
  check (avatar_path ~ ('^' || user_id::text || '/[A-Za-z0-9._-]{1,80}$'));

-- The effective menu exposes the photo too (columns can only be appended).
create or replace view public.branch_menu with (security_invoker = true) as
select b.id                                    as branch_id,
       mi.tenant_id,
       mi.id                                   as menu_item_id,
       mi.category_id,
       mi.name,
       mi.description,
       mi.image_url,
       mi.attributes,
       mi.sort,
       coalesce(o.price, mi.price)             as price,
       mi.active and coalesce(o.available, true) as available,
       coalesce(o.station_key, mi.station_key) as station_key,
       mi.image_path
  from public.menu_items mi
  join public.branches b on b.tenant_id = mi.tenant_id
  left join public.menu_item_branch_overrides o
         on o.branch_id = b.id and o.menu_item_id = mi.id;

-- -----------------------------------------------------------------------------
-- Customers (members). One row per person per brand; LINE is the first way in.
-- -----------------------------------------------------------------------------
alter table public.tenants add column line_login_channel_id text check (line_login_channel_id ~ '^\d{6,20}$');
grant update (line_login_channel_id) on public.tenants to authenticated;

create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  line_user_id  text check (line_user_id ~ '^U[0-9a-f]{32}$'),
  display_name  text check (length(display_name) <= 100),
  -- LINE's profile picture (their CDN); we never copy the file.
  picture_url   text check (length(picture_url) <= 500 and picture_url ~ '^https://([a-z0-9-]+\.)*line-scdn\.net/[^\s"<>]+$'),
  phone         text check (phone ~ '^\+?[0-9]{9,15}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  unique (tenant_id, line_user_id),
  unique (id, tenant_id)
);
create index on public.customers (tenant_id, last_seen_at desc);

alter table public.customers enable row level security;
create policy "read customers" on public.customers for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('member.read')));
create policy "manage customers" on public.customers for update to authenticated
  using (tenant_id in (select app.my_brand_tenant_ids('member.manage')))
  with check (tenant_id in (select app.my_brand_tenant_ids('member.manage')));
revoke all on public.customers from anon;
revoke insert, delete on public.customers from authenticated;
grant update (display_name, phone) on public.customers to authenticated;
create trigger audit after insert or update or delete on public.customers
  for each row execute function app.audit();

-- Called by the server (service role) once it has verified the LINE ID token.
create or replace function public.upsert_line_customer(
  p_tenant uuid, p_line_user_id text, p_name text, p_picture_url text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.customers (tenant_id, line_user_id, display_name, picture_url)
  values (p_tenant, p_line_user_id, left(p_name, 100), p_picture_url)
  on conflict (tenant_id, line_user_id) do update
    set display_name = coalesce(public.customers.display_name, excluded.display_name),
        picture_url = excluded.picture_url,
        last_seen_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function public.upsert_line_customer from public, anon, authenticated;
grant execute on function public.upsert_line_customer to service_role;
-- Storage policies run as the signed-in user, so they need to call it.
revoke execute on function app.path_uuid from public, anon;
grant execute on function app.path_uuid to authenticated;

-- QR menu: the photo path too.
create or replace function public.qr_menu(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c record;
begin
  select * into c from app.qr_context(p_token);
  if not found then
    raise exception 'ไม่พบโต๊ะนี้ หรือ QR หมดอายุแล้ว' using errcode = 'PT404';
  end if;

  return jsonb_build_object(
    'shop', (select jsonb_build_object('name', tn.name, 'theme', tn.theme) from public.tenants tn where tn.id = c.tenant_id),
    'branch', (select jsonb_build_object('name', b.name, 'theme', b.theme) from public.branches b where b.id = c.branch_id),
    'table', c.table_label,
    'orderingOpen', c.qr_enabled and coalesce(c.session_status = 'open', false),
    'session', case when c.session_id is null then null else (
      select jsonb_build_object(
        'label', s.label, 'dueAt', s.due_at,
        'buffet', case when s.buffet_package_id is null then null else jsonb_build_object(
          'name', p.name,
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
               'stationKey', m.station_key) order by m.sort, m.name)
        from public.branch_menu m where m.branch_id = c.branch_id and m.available), '[]')
  );
end $$;
