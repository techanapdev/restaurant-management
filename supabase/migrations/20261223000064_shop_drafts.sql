-- Accepting a landing-page request prepares its shop: a draft the setup team finishes. Nothing is
-- created and nobody outside the team hears of it until someone on the team confirms.

create table public.shop_drafts (
  request_id        uuid primary key references public.sales_leads (id) on delete cascade, -- the yearly purge takes it along
  name              text not null check (char_length(name) between 1 and 80),
  slug              text check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  plan_key          text references public.plans (key),
  business_type     public.business_type, -- the landing form does not ask
  owner_email       text check (char_length(owner_email) <= 200 and owner_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  first_branch_name text not null default 'สาขาหลัก' check (char_length(first_branch_name) between 1 and 80),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.shop_drafts (plan_key) where plan_key is not null;
alter table public.shop_drafts enable row level security; -- no policies: read and written through the functions below
revoke all on public.shop_drafts from anon, authenticated;

-- A trigger, so every way of accepting (the button or the status list) prepares the draft in the same transaction.
create function app.draft_accepted_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shop_drafts (request_id, name, plan_key, owner_email)
  values (new.id, coalesce(nullif(trim(left(trim(new.shop_name), 80)), ''), 'ร้านใหม่'), new.plan_key, lower(new.email))
  on conflict (request_id) do nothing;
  if found then
    insert into public.notifications (user_id, kind, title, body, link)
    select s.user_id, 'shop.draft', 'มีร่างร้านใหม่รอเซตอัป', left(new.shop_name, 80), '/setup'
      from public.platform_staff s
     where s.active and s.role = 'setup' and s.user_id is distinct from auth.uid();
  end if;
  return null;
end $$;
create trigger draft_accepted_request after update of status on public.sales_leads
  for each row when (new.status = 'contacted' and old.status <> 'contacted' and new.tenant_id is null and new.opened_tenant_id is null)
  execute function app.draft_accepted_request();

-- Requests accepted before today.
insert into public.shop_drafts (request_id, name, plan_key, owner_email)
select id, coalesce(nullif(trim(left(trim(shop_name), 80)), ''), 'ร้านใหม่'), plan_key, lower(email)
  from public.sales_leads where status = 'contacted' and tenant_id is null and opened_tenant_id is null;

-- Drafts still to be opened, oldest first. The team sees what it needs to set the shop up; the
-- contact's name, phone and message stay with those who answer requests.
create function public.shop_draft_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'requestId', d.request_id, 'name', d.name, 'slug', d.slug, 'planKey', d.plan_key, 'businessType', d.business_type,
             'ownerEmail', d.owner_email, 'firstBranchName', d.first_branch_name, 'branchCount', l.branch_count,
             'updatedAt', d.updated_at,
             'assignee', (select coalesce(nullif(p.display_name, ''), 'ทีมงาน') from public.profiles p where p.user_id = l.assigned_to))
             order by d.created_at, d.request_id)
      from public.shop_drafts d join public.sales_leads l on l.id = d.request_id
     where l.status = 'contacted' and l.opened_tenant_id is null), '[]');
end $$;

create function public.save_shop_draft(p_request uuid, p_name text, p_slug text, p_plan_key text, p_owner_email text,
                                       p_business_type public.business_type, p_first_branch_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_staff() then
    raise exception 'ไม่พบร่างร้านนี้' using errcode = 'PT404';
  end if;
  -- Same lock order as opening the shop: the request, then its draft.
  perform 1 from public.sales_leads where id = p_request and status = 'contacted' and opened_tenant_id is null for update;
  if not found then
    raise exception 'ไม่พบร่างร้านนี้' using errcode = 'PT404';
  end if;
  update public.shop_drafts
     set name = trim(p_name), slug = nullif(trim(p_slug), ''), plan_key = p_plan_key, owner_email = nullif(lower(trim(p_owner_email)), ''),
         business_type = p_business_type, first_branch_name = trim(p_first_branch_name), updated_at = now()
   where request_id = p_request;
  if not found then
    raise exception 'ไม่พบร่างร้านนี้' using errcode = 'PT404';
  end if;
end $$;

-- As before, and now also the rest of our team once the request is accepted. The draft goes when the shop exists.
create or replace function public.create_tenant_from_request(
  p_request uuid, p_name text, p_slug text, p_plan_key text, p_owner_email text, p_business_type public.business_type,
  p_first_branch_name text, p_partner_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.sales_leads;
  r jsonb;
begin
  select * into l from public.sales_leads where id = p_request for update;
  if not found or not (app.is_platform_admin() or (app.is_platform_staff()
       and exists (select 1 from public.shop_drafts where request_id = p_request) and l.status = 'contacted')) then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
  if l.tenant_id is not null or l.opened_tenant_id is not null then
    raise exception 'เปิดร้านจากคำขอนี้ไปแล้ว' using errcode = 'PT409';
  end if;
  r := public.create_tenant(p_name, p_slug, p_plan_key, p_owner_email, p_business_type, p_first_branch_name, p_partner_id);
  update public.sales_leads
     set opened_tenant_id = (r ->> 'tenantId')::uuid, status = 'won', updated_at = now(), assigned_to = coalesce(assigned_to, auth.uid())
   where id = l.id;
  delete from public.shop_drafts where request_id = l.id;
  return r;
end $$;

revoke execute on function app.draft_accepted_request() from public, anon, authenticated;
revoke execute on function public.shop_draft_list(), public.save_shop_draft(uuid, text, text, text, text, public.business_type, text) from public, anon;
grant execute on function public.shop_draft_list(), public.save_shop_draft(uuid, text, text, text, text, public.business_type, text) to authenticated;
