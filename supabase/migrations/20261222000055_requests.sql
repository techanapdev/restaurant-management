-- One inbox for everyone who asks to be contacted: people from the landing page (sales leads) and
-- shops already on the system. A shop's request goes to its partner, or to us when it is ours or the
-- partner has nobody signed up. The person asking sees where it stands.

alter table public.sales_leads
  add column tenant_id        uuid references public.tenants (id) on delete cascade,
  add column partner_id       uuid references public.partners (id) on delete set null,
  add column topic            text check (topic in ('plan', 'payment', 'branches', 'setup', 'other')),
  add column created_by       uuid references auth.users (id) on delete set null,
  add column assigned_to      uuid references auth.users (id) on delete set null,
  add column opened_tenant_id uuid references public.tenants (id) on delete set null,
  alter column phone drop not null,
  alter column branch_count drop not null,
  alter column privacy_notice_version drop not null,
  -- A landing-page lead still needs all it needed before; a shop's request needs a topic instead.
  add constraint sales_leads_source check (case when tenant_id is null
    then phone is not null and branch_count is not null and privacy_notice_version is not null and partner_id is null
    else topic is not null end);
create unique index sales_leads_one_open_per_shop on public.sales_leads (tenant_id) where status in ('new', 'contacted');
create index on public.sales_leads (tenant_id);
create index on public.sales_leads (partner_id) where partner_id is not null;
create index on public.sales_leads (created_by) where created_by is not null;
create index on public.sales_leads (assigned_to) where assigned_to is not null;
create index on public.sales_leads (opened_tenant_id) where opened_tenant_id is not null;
create index sales_leads_newest on public.sales_leads (created_at desc);

create policy "partners read their shops' requests" on public.sales_leads for select to authenticated
  using (partner_id in (select app.my_partner_ids()));

-- Admins handle everything; a partner's people only what was sent to their partner.
create or replace function app.can_handle_request(p_partner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_platform_admin() or coalesce(p_partner in (select app.my_partner_ids()), false)
$$;
revoke execute on function app.can_handle_request(uuid) from public, anon, authenticated;

create or replace function public.shop_contact(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.read')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'partnerName', p.name, 'phone', c.phone, 'lineUrl', c.line_url, 'email', c.email,
           'request', (select jsonb_build_object('status', l.status, 'topic', l.topic, 'createdAt', l.created_at)
                         from public.sales_leads l where l.tenant_id = t.id and l.updated_at > now() - interval '30 days'
                        order by l.created_at desc limit 1))
    into r
    from public.tenants t
    left join public.partners p on p.id = t.sold_by_partner_id and t.managed_by = 'partner'
    left join public.contact_channels c on c.partner_id is not distinct from p.id
   where t.id = p_tenant;
  return r;
end $$;
revoke execute on function public.shop_contact(uuid) from public, anon;
grant execute on function public.shop_contact(uuid) to authenticated;

-- "Please contact me" from inside a shop. One open request at a time.
create or replace function public.request_shop_contact(p_tenant uuid, p_topic text, p_message text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t         public.tenants;
  v_partner uuid;
  v_id      uuid;
begin
  if p_tenant not in (select app.my_brand_tenant_ids('tenant.read')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into t from public.tenants where id = p_tenant for update; -- two presses at once: one request
  select id into v_id from public.sales_leads where tenant_id = p_tenant and status in ('new', 'contacted');
  if found then
    return v_id;
  end if;
  if t.managed_by = 'partner' then
    select pm.partner_id into v_partner from public.partner_members pm
      join public.partners p on p.id = pm.partner_id and p.active
     where pm.partner_id = t.sold_by_partner_id limit 1;
  end if;

  insert into public.sales_leads (tenant_id, partner_id, topic, created_by, shop_name, contact_name, email, plan_key, message)
  select t.id, v_partner, p_topic, u.id, left(t.name, 120),
         left(coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)), 100), u.email, t.plan_key, nullif(trim(p_message), '')
    from auth.users u left join public.profiles p on p.user_id = u.id where u.id = auth.uid()
  returning id into v_id;

  insert into public.notifications (tenant_id, user_id, kind, title, body, link)
  select t.id, who.user_id, 'shop.contact', 'ร้านขอให้ติดต่อกลับ', left(t.name, 80), '/requests/' || v_id
    from (select pm.user_id from public.partner_members pm where pm.partner_id = v_partner
          union
          select ps.user_id from public.platform_staff ps where v_partner is null and ps.active and ps.role = 'admin') who;
  return v_id;
end $$;
revoke execute on function public.request_shop_contact(uuid, text, text) from public, anon;
grant execute on function public.request_shop_contact(uuid, text, text) to authenticated;

-- One page of the inbox, and how many there are in each status for the same search.
create or replace function public.request_list(p_status text default null, p_search text default null, p_page int default 1, p_size int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin  boolean := app.is_platform_admin();
  v_search text := lower(trim(coalesce(p_search, '')));
  v_digits text := regexp_replace(coalesce(p_search, ''), '[\s-]', '', 'g');
  v_size   int := least(greatest(coalesce(p_size, 20), 1), 100);
  r        jsonb;
begin
  if not v_admin and not exists (select 1 from app.my_partner_ids()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  with hit as (
    select l.* from public.sales_leads l
     where (v_admin or l.partner_id in (select app.my_partner_ids()))
       and (v_search = '' or position(v_search in lower(l.shop_name)) > 0 or position(v_search in lower(l.contact_name)) > 0
            or position(v_search in lower(coalesce(l.email, ''))) > 0
            or (v_digits ~ '^\+?[0-9]{3,}$' and position(v_digits in l.phone) > 0))),
  page as (
    select h.* from hit h where p_status is null or h.status = p_status
     order by h.created_at desc, h.id limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size)
  select jsonb_build_object(
    'counts', (select jsonb_object_agg(s, (select count(*) from hit where status = s)) from unnest(array['new', 'contacted', 'won', 'lost']) s),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'fromShop', p.tenant_id is not null, 'shopName', p.shop_name, 'contactName', p.contact_name, 'topic', p.topic,
        'planKey', p.plan_key, 'status', p.status, 'createdAt', p.created_at, 'partnerName', pa.name,
        'assignee', case when p.assigned_to is not null then coalesce(nullif(pr.display_name, ''), 'ทีมงาน') end)
        order by p.created_at desc, p.id)
      from page p left join public.partners pa on pa.id = p.partner_id
                  left join public.profiles pr on pr.user_id = p.assigned_to), '[]'))
    into r;
  return r;
end $$;
revoke execute on function public.request_list(text, text, int, int) from public, anon;
grant execute on function public.request_list(text, text, int, int) to authenticated;

create or replace function public.request_detail(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.sales_leads;
begin
  select * into l from public.sales_leads where id = p_request;
  if not found or not app.can_handle_request(l.partner_id) then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'id', l.id, 'fromShop', l.tenant_id is not null, 'shopName', l.shop_name, 'contactName', l.contact_name, 'phone', l.phone,
    'email', l.email, 'branchCount', l.branch_count, 'planKey', l.plan_key, 'topic', l.topic, 'message', l.message,
    'status', l.status, 'createdAt', l.created_at, 'updatedAt', l.updated_at,
    'partnerName', (select name from public.partners where id = l.partner_id),
    'assignee', (select coalesce(nullif(p.display_name, ''), 'ทีมงาน') from public.profiles p where p.user_id = l.assigned_to),
    'mine', l.assigned_to is not distinct from auth.uid(),
    'openedTenantId', l.opened_tenant_id,
    'openedTenantName', (select name from public.tenants where id = l.opened_tenant_id));
end $$;
revoke execute on function public.request_detail(uuid) from public, anon;
grant execute on function public.request_detail(uuid) to authenticated;

-- Moving a request takes it on, unless someone already has; a shop is told where its request stands.
create or replace function public.set_sales_lead_status(p_lead uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.sales_leads;
begin
  select * into l from public.sales_leads where id = p_lead for update;
  if not found or not app.can_handle_request(l.partner_id) then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  if p_status is null or p_status not in ('new', 'contacted', 'won', 'lost') then
    raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if l.status = p_status then
    return;
  end if;
  if l.tenant_id is not null and p_status in ('new', 'contacted') and exists (
       select 1 from public.sales_leads o where o.tenant_id = l.tenant_id and o.id <> l.id and o.status in ('new', 'contacted')) then
    raise exception 'ร้านนี้มีคำขอใหม่ที่เปิดอยู่แล้ว' using errcode = 'PT409';
  end if;
  update public.sales_leads
     set status = p_status, updated_at = now(), assigned_to = case when p_status = 'new' then null else coalesce(assigned_to, auth.uid()) end
   where id = l.id;
  if l.tenant_id is not null and l.created_by is not null and p_status <> 'new' then
    insert into public.notifications (tenant_id, user_id, kind, title, body, link)
    values (l.tenant_id, l.created_by, 'shop.contact',
            case p_status when 'contacted' then 'กำลังดำเนินการตามคำขอของคุณ' when 'won' then 'คำขอของคุณเสร็จแล้ว' else 'ปิดคำขอของคุณแล้ว' end,
            '', '/t/' || l.tenant_id || '/plan');
  end if;
end $$;

create or replace function public.take_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.sales_leads;
begin
  select * into l from public.sales_leads where id = p_request for update;
  if not found or not app.can_handle_request(l.partner_id) then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  update public.sales_leads set assigned_to = auth.uid(), updated_at = now() where id = l.id;
  if l.status = 'new' then
    perform public.set_sales_lead_status(l.id, 'contacted');
  end if;
end $$;
revoke execute on function public.take_request(uuid) from public, anon;
grant execute on function public.take_request(uuid) to authenticated;

-- Open the shop someone asked for on the landing page. Once per request.
create or replace function public.create_tenant_from_request(p_request uuid, p_name text, p_slug text, p_plan_key text, p_owner_email text,
  p_business_type public.business_type, p_first_branch_name text, p_partner_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.sales_leads;
  r jsonb;
begin
  select * into l from public.sales_leads where id = p_request for update;
  if not found or not app.is_platform_admin() then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  if l.tenant_id is not null or l.opened_tenant_id is not null then
    raise exception 'เปิดร้านจากคำขอนี้ไปแล้ว' using errcode = 'PT409';
  end if;
  r := public.create_tenant(p_name, p_slug, p_plan_key, p_owner_email, p_business_type, p_first_branch_name, p_partner_id);
  update public.sales_leads
     set opened_tenant_id = (r ->> 'tenantId')::uuid, status = 'won', updated_at = now(), assigned_to = coalesce(assigned_to, auth.uid())
   where id = l.id;
  return r;
end $$;
revoke execute on function public.create_tenant_from_request(uuid, text, text, text, text, public.business_type, text, uuid) from public, anon;
grant execute on function public.create_tenant_from_request(uuid, text, text, text, text, public.business_type, text, uuid) to authenticated;
