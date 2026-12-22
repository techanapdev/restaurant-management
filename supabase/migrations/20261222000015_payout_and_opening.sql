-- Opening the shop, and who may change where the money goes (requirement-form
-- item 3).
--
-- The setup team fills in each branch's payout details (PromptPay, bank
-- account) in branches.settings.payment. The owner checks the shop is ready
-- (tax details, payout for every branch, a priced menu) and presses "open
-- shop" themselves. From then on only the owner may change payout details,
-- whatever path the write takes (a trigger guards the column), and every
-- change notifies the owners in the app.

alter table public.tenants
  add column opened_at timestamptz,
  add column opened_by uuid references auth.users (id);

-- -----------------------------------------------------------------------------
-- PT403: refused on purpose, with a message meant for the user (the API
-- shows it; plain 42501 errors get a generic text).

-- -----------------------------------------------------------------------------
-- In-app notifications (one row per recipient)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid references public.tenants (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind ~ '^[a-z_.]{3,40}$'),
  title      text not null check (length(title) <= 200),
  body       text not null default '' check (length(body) <= 2000),
  link       text check (link ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index on public.notifications (user_id, created_at desc);
create index on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "mark own read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

-- The tenant's current owners (normally one).
create or replace function app.owner_ids(p_tenant uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ra.user_id from public.role_assignments ra
   where ra.tenant_id = p_tenant and ra.role_key = 'owner'
     and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now())
$$;

create or replace function app.is_owner(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) in (select app.owner_ids(p_tenant))
$$;

create or replace function app.notify_owners(
  p_tenant uuid, p_kind text, p_title text, p_body text, p_link text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  select p_tenant, o, p_kind, p_title, p_body, p_link from app.owner_ids(p_tenant) o
$$;

-- "••••5678": enough to recognise an account in a notification.
create or replace function app.mask_tail(p text) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(p, '') = '' then '-' else '••••' || right(regexp_replace(p, '\D', '', 'g'), 4) end
$$;

-- -----------------------------------------------------------------------------
-- Payout guard: every change to settings.payment, by any path.
-- -----------------------------------------------------------------------------
create or replace function app.guard_branch_payout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t       public.tenants;
  old_p   jsonb := coalesce(old.settings -> 'payment', '{}');
  new_p   jsonb := coalesce(new.settings -> 'payment', '{}');
  v_actor text;
begin
  if old_p = new_p then
    return new;
  end if;
  select * into t from public.tenants where id = new.tenant_id;

  if auth.uid() is not null then
    if t.opened_at is not null and not app.is_owner(new.tenant_id) then
      raise exception 'หลังเปิดร้านแล้ว เฉพาะเจ้าของร้านเปลี่ยนบัญชีรับเงินได้' using errcode = 'PT403';
    end if;
    if t.opened_at is null and not (app.is_owner(new.tenant_id)
         or app.can_at(new.tenant_id, new.id, 'branch.settings')
         or new.tenant_id in (select app.my_brand_tenant_ids('branch.manage'))) then
      raise exception 'ไม่มีสิทธิ์ตั้งบัญชีรับเงินของสาขานี้' using errcode = 'PT403';
    end if;
  end if;

  if coalesce(new_p ->> 'promptPayId', '') <> ''
     and not (new_p ->> 'promptPayId' ~ '^(0\d{9}|66\d{9}|\d{13}|\d{15})$') then
    raise exception 'พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก เลขประจำตัว 13 หลัก หรือ e-Wallet 15 หลัก';
  end if;
  if coalesce(new_p ->> 'accountNumber', '') <> '' and not (new_p ->> 'accountNumber' ~ '^\d{10,15}$') then
    raise exception 'เลขบัญชีธนาคารต้องเป็นตัวเลข 10-15 หลัก';
  end if;

  select coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1), 'ระบบ') into v_actor
    from (select auth.uid() as id) me
    left join auth.users u on u.id = me.id
    left join public.profiles p on p.user_id = me.id;

  perform app.notify_owners(
    new.tenant_id, 'payout.changed',
    'บัญชีรับเงิน ' || new.name || ' ถูกเปลี่ยน',
    'โดย ' || coalesce(v_actor, 'ระบบ') || ' · พร้อมเพย์ ' || app.mask_tail(old_p ->> 'promptPayId') || ' → '
      || app.mask_tail(new_p ->> 'promptPayId') || ' · บัญชีธนาคาร ' || app.mask_tail(old_p ->> 'accountNumber')
      || ' → ' || app.mask_tail(new_p ->> 'accountNumber')
      || ' หากคุณไม่ได้เป็นคนเปลี่ยน ให้ตรวจสอบทันที',
    '/t/' || new.tenant_id || '/payout');
  return new;
end $$;

create trigger branches_guard_payout before update of settings on public.branches
  for each row execute function app.guard_branch_payout();

-- Branch payout as one call (the trigger does the checks and notifications).
create or replace function public.set_branch_payout(p_branch uuid, p_payment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.branches;
  clean jsonb;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  clean := jsonb_strip_nulls(jsonb_build_object(
    'promptPayId', nullif(regexp_replace(coalesce(p_payment ->> 'promptPayId', ''), '[\s-]', '', 'g'), ''),
    'bankName', nullif(left(trim(coalesce(p_payment ->> 'bankName', '')), 80), ''),
    'accountName', nullif(left(trim(coalesce(p_payment ->> 'accountName', '')), 120), ''),
    'accountNumber', nullif(regexp_replace(coalesce(p_payment ->> 'accountNumber', ''), '[\s-]', '', 'g'), '')));
  update public.branches set settings = jsonb_set(settings, '{payment}', clean) where id = p_branch;
  return clean;
end $$;

-- -----------------------------------------------------------------------------
-- Ready to open? A checklist the owner and the setup team both see.
-- -----------------------------------------------------------------------------
create or replace function public.shop_readiness(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t      public.tenants;
  checks jsonb := '[]';
  b      record;
  v_ok   boolean;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.read')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into t from public.tenants where id = p_tenant;

  v_ok := not t.vat_registered or (app.valid_thai_tax_id(coalesce(t.tax_id, '')) and coalesce(t.legal_name, '') <> '');
  checks := checks || jsonb_build_object('key', 'tax', 'ok', v_ok,
    'label', case when t.vat_registered then 'ข้อมูลภาษี: เลขผู้เสียภาษีและชื่อนิติบุคคล' else 'ข้อมูลภาษี (ไม่ได้จด VAT)' end);

  for b in select * from public.branches where tenant_id = p_tenant and active order by name loop
    checks := checks || jsonb_build_object('key', 'payout:' || b.id, 'ok',
      coalesce(b.settings -> 'payment' ->> 'promptPayId', '') <> ''
        or coalesce(b.settings -> 'payment' ->> 'accountNumber', '') <> '',
      'label', 'บัญชีรับเงิน ' || b.name, 'branchId', b.id);
    if t.vat_registered then
      checks := checks || jsonb_build_object('key', 'taxaddress:' || b.id,
        'ok', coalesce(b.settings -> 'tax' ->> 'address', '') <> '',
        'label', 'ที่อยู่ในใบกำกับภาษี ' || b.name, 'branchId', b.id);
    end if;
  end loop;

  checks := checks || jsonb_build_object('key', 'menu', 'label', 'มีเมนูที่ตั้งราคาแล้วอย่างน้อย 1 รายการ',
    'ok', exists (select 1 from public.menu_items where tenant_id = p_tenant and active and price > 0));
  checks := checks || jsonb_build_object('key', 'buffet', 'label', 'แพ็กเกจบุฟเฟต์ที่เปิดใช้มีราคา',
    'ok', not exists (select 1 from public.buffet_packages where tenant_id = p_tenant and active and price_adult <= 0));

  return jsonb_build_object(
    'tenantName', t.name, 'openedAt', t.opened_at, 'isOwner', app.is_owner(p_tenant),
    'ready', not exists (select 1 from jsonb_array_elements(checks) c where not (c ->> 'ok')::boolean),
    'checks', checks);
end $$;

-- The owner opens the shop. From here payout details are the owner's alone.
create or replace function public.open_shop(p_tenant uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  missing text;
begin
  if not app.is_owner(p_tenant) then
    raise exception 'เฉพาะเจ้าของร้านเปิดร้านได้' using errcode = 'PT403';
  end if;
  r := public.shop_readiness(p_tenant);
  if r ->> 'openedAt' is not null then
    raise exception 'ร้านเปิดแล้ว' using errcode = 'PT409';
  end if;
  select string_agg(c ->> 'label', ', ') into missing
    from jsonb_array_elements(r -> 'checks') c where not (c ->> 'ok')::boolean;
  if missing is not null then
    raise exception 'ยังเปิดร้านไม่ได้: %', missing;
  end if;

  update public.tenants set opened_at = now(), opened_by = auth.uid(), status = 'active' where id = p_tenant;
  perform app.notify_owners(p_tenant, 'shop.opened', 'เปิดร้านแล้ว',
    'จากนี้เฉพาะเจ้าของร้านเปลี่ยนบัญชีรับเงินได้ และจะมีแจ้งเตือนทุกครั้งที่เปลี่ยน', '/t/' || p_tenant || '/payout');
  return public.shop_readiness(p_tenant);
end $$;

revoke execute on function app.owner_ids, app.is_owner, app.notify_owners, app.guard_branch_payout
  from public, anon, authenticated;
revoke execute on function public.set_branch_payout, public.shop_readiness, public.open_shop from public, anon;
grant execute on function public.set_branch_payout, public.shop_readiness, public.open_shop to authenticated;
