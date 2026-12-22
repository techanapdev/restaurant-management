-- =============================================================================
-- Member privacy (PDPA): consent at sign-up, export and erasure on request.
--
--  * Signing a member up by phone at the counter needs the customer's consent
--    to keep their data for points, after the cashier has shown the privacy
--    notice. The notice version and time are stored; marketing consent is a
--    separate, optional choice (customers.marketing_consent_at, from 000026).
--  * LINE sign-ups can record the same consent through the 6-argument
--    upsert_line_customer (the LIFF page passes it once it asks); the
--    original 4-argument form keeps working unchanged.
--  * Owners and brand managers (member.manage) can export one member's data
--    and erase a member. Erasing keeps bills (tax law) but removes the link
--    to the person; the points ledger goes with the member, and earlier
--    audit snapshots of the member row are redacted. Both requests are logged
--    in the audit log without personal data.
--  * privacy_notice_info(slug) lets anyone open the shop's privacy notice page.
-- =============================================================================

alter table public.customers
  add column privacy_notice_version text check (privacy_notice_version ~ '^[A-Za-z0-9._-]{1,20}$'),
  add column privacy_consented_at timestamptz,
  add constraint customers_privacy_consent_pair
    check ((privacy_notice_version is null) = (privacy_consented_at is null));
comment on column public.customers.privacy_notice_version is
  'Version of the privacy notice the member was shown when they agreed to keep their data for points.';
comment on column public.customers.privacy_consented_at is
  'When the member agreed to the shop keeping their data for points; null for LINE/imported members who have not been asked yet.';

-- Refuses an unknown-looking notice version (the message is for the cashier).
create or replace function app.privacy_version(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(p, '') !~ '^[A-Za-z0-9._-]{1,20}$' then
    raise exception 'แจ้งเรื่องข้อมูลส่วนตัวและขอความยินยอมจากลูกค้าก่อนสมัคร' using errcode = 'P0001';
  end if;
  return p;
end $$;
revoke execute on function app.privacy_version from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Sign-up by phone: consent required to add a member.
-- -----------------------------------------------------------------------------
drop function public.member_by_phone(uuid, text, text);
create function public.member_by_phone(
  p_tenant uuid, p_phone text, p_name text default null,
  p_privacy_version text default null, p_marketing boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := app.thai_phone(p_phone);
  c public.customers;
begin
  if p_tenant not in (select app.my_tenant_ids('member.read')) then
    raise exception 'ไม่มีสิทธิ์ดูสมาชิก' using errcode = 'PT403';
  end if;
  select * into c from public.customers where tenant_id = p_tenant and phone = v_phone;
  if not found and coalesce(trim(p_name), '') <> '' then
    if not exists (select 1 from public.branches br where br.tenant_id = p_tenant
                      and br.id in (select app.my_branch_ids('bill.settle'))) then
      raise exception 'ไม่มีสิทธิ์เพิ่มสมาชิก' using errcode = 'PT403';
    end if;
    insert into public.customers (tenant_id, phone, display_name,
                                  privacy_notice_version, privacy_consented_at, marketing_consent_at)
    values (p_tenant, v_phone, left(trim(p_name), 100),
            app.privacy_version(p_privacy_version), now(),
            case when coalesce(p_marketing, false) then now() end)
    returning * into c;
  end if;
  if c.id is null then return null; end if;
  return jsonb_build_object('id', c.id, 'name', c.display_name, 'phone', c.phone, 'points', c.points);
end $$;
revoke execute on function public.member_by_phone from public, anon;
grant execute on function public.member_by_phone to authenticated;

-- -----------------------------------------------------------------------------
-- LINE sign-up with consent (service role, after LINE verified the token).
-- p_privacy_version null = not asked this time (nothing recorded);
-- p_marketing false never clears an earlier yes (withdrawal is a separate act).
-- -----------------------------------------------------------------------------
create or replace function public.upsert_line_customer(
  p_tenant uuid, p_line_user_id text, p_name text, p_picture_url text,
  p_privacy_version text, p_marketing boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_version text := case when p_privacy_version is not null then app.privacy_version(p_privacy_version) end;
  v_mark    timestamptz := case when coalesce(p_marketing, false) and v_version is not null then now() end;
  v_id uuid;
begin
  insert into public.customers (tenant_id, line_user_id, display_name, picture_url,
                                privacy_notice_version, privacy_consented_at, marketing_consent_at)
  values (p_tenant, p_line_user_id, left(p_name, 100), p_picture_url,
          v_version, case when v_version is not null then now() end, v_mark)
  on conflict (tenant_id, line_user_id) do update
    set display_name = coalesce(public.customers.display_name, excluded.display_name),
        picture_url = excluded.picture_url,
        last_seen_at = now(),
        privacy_notice_version = coalesce(excluded.privacy_notice_version, public.customers.privacy_notice_version),
        privacy_consented_at = coalesce(excluded.privacy_consented_at, public.customers.privacy_consented_at),
        marketing_consent_at = coalesce(public.customers.marketing_consent_at, excluded.marketing_consent_at)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function public.upsert_line_customer(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.upsert_line_customer(uuid, text, text, text, text, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- Data-subject requests (member.manage = owner, brand manager)
-- -----------------------------------------------------------------------------
create or replace function app.member_for_request(p_customer uuid) returns public.customers
language plpgsql stable security definer set search_path = '' as $$
declare c public.customers;
begin
  select * into c from public.customers where id = p_customer;
  if not found or c.tenant_id not in (select app.my_brand_tenant_ids('member.manage')) then
    raise exception 'ไม่พบสมาชิก' using errcode = 'PT404';
  end if;
  return c;
end $$;
revoke execute on function app.member_for_request from public, anon, authenticated;

create or replace function app.log_member_request(c public.customers, p_action text, p_detail jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log
    (tenant_id, actor_user_id, via_grant_id, channel, action, table_name, row_id, old_data, new_data)
  values
    (c.tenant_id, auth.uid(), app.support_grant_in_use(c.tenant_id), app.request_channel(),
     p_action, 'customers', c.id::text, null, p_detail);
end $$;
revoke execute on function app.log_member_request from public, anon, authenticated;

-- Everything the shop holds about one member, for a copy-of-my-data request.
-- Bills are references (branch, time, totals, points): no items, staff or
-- other guests at the table.
create or replace function public.export_member(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  perform app.log_member_request(c, 'member_export',
    jsonb_build_object('bills', jsonb_array_length(v -> 'bills'), 'ledgerRows', jsonb_array_length(v -> 'pointsLedger')));
  return v;
end $$;

-- Erase a member on request. Bills stay (tax records) without the member;
-- the points ledger is removed with them (FK cascade); earlier audit
-- snapshots of the member row are redacted so the log keeps no name/phone.
create or replace function public.erase_member(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.customers;
  v_bills  int;
  v_ledger int;
begin
  c := app.member_for_request(p_customer);
  perform 1 from public.customers where id = c.id for update;
  if exists (select 1 from public.bills where customer_id = c.id and status = 'open') then
    raise exception 'สมาชิกนี้อยู่ในบิลที่ยังไม่ปิด ปิดบิลหรือเอาสมาชิกออกจากบิลก่อน' using errcode = 'P0001';
  end if;

  update public.bills set customer_id = null where customer_id = c.id and tenant_id = c.tenant_id;
  get diagnostics v_bills = row_count;
  select count(*) into v_ledger from public.points_ledger where customer_id = c.id;
  delete from migration.source_refs where tenant_id = c.tenant_id and entity = 'member' and target_id = c.id;
  delete from public.customers where id = c.id;

  update public.audit_log
     set old_data = case when old_data is not null then jsonb_build_object('id', c.id, 'redacted', true) end,
         new_data = case when new_data is not null then jsonb_build_object('id', c.id, 'redacted', true) end
   where table_name = 'customers' and row_id = c.id::text and tenant_id = c.tenant_id;

  perform app.log_member_request(c, 'member_erase',
    jsonb_build_object('billsUnlinked', v_bills, 'ledgerRowsRemoved', v_ledger));
  return jsonb_build_object('billsUnlinked', v_bills, 'ledgerRowsRemoved', v_ledger);
end $$;

revoke execute on function public.export_member, public.erase_member from public, anon;
grant execute on function public.export_member, public.erase_member to authenticated;

-- -----------------------------------------------------------------------------
-- Public privacy notice page: only the shop's names (no login).
-- -----------------------------------------------------------------------------
create or replace function public.privacy_notice_info(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'legalName', t.legal_name)
    from public.tenants t
   where t.slug = lower(p_slug) and t.status <> 'closed'
$$;
revoke execute on function public.privacy_notice_info from public;
grant execute on function public.privacy_notice_info to anon, authenticated;
