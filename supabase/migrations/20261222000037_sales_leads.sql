-- Sales leads from the public landing page ("ขอติดต่อ / ทดลองใช้").
--
-- Not tenant data: a lead is a restaurant that is not a customer yet. We are the data
-- controller here. Only the landing API (service_role, after its rate limit) can add one,
-- through submit_sales_lead; platform admins read them and move them along the pipeline.
-- Retention: one year after the last change (docs/privacy/data-retention.md), see purge below.

create table public.sales_leads (
  id                     uuid primary key default gen_random_uuid(),
  shop_name              text not null check (char_length(shop_name) between 1 and 120),
  contact_name           text not null check (char_length(contact_name) between 1 and 100),
  phone                  text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  email                  text check (email is null or (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  branch_count           int  not null check (branch_count between 1 and 500),
  plan_key               text references public.plans (key),
  message                text check (message is null or char_length(message) <= 1000),
  privacy_notice_version text not null check (privacy_notice_version ~ '^[A-Za-z0-9._-]{1,20}$'),
  consented_at           timestamptz not null default now(),
  status                 text not null default 'new' check (status in ('new', 'contacted', 'won', 'lost')),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index sales_leads_open on public.sales_leads (created_at desc) where status in ('new', 'contacted');
create index sales_leads_phone on public.sales_leads (phone, created_at desc);

alter table public.sales_leads enable row level security;

create policy "platform admins read leads" on public.sales_leads
  for select to authenticated using ((select app.is_platform_admin()));

revoke all on public.sales_leads from public, anon, authenticated;
grant select on public.sales_leads to authenticated;

-- -----------------------------------------------------------------------------
-- Add (landing API only). The same phone again within a day returns the first lead
-- instead of piling up duplicates from double submits.
-- -----------------------------------------------------------------------------
create or replace function public.submit_sales_lead(
  p_shop_name text, p_contact_name text, p_phone text, p_branch_count int, p_privacy_notice_version text,
  p_email text default null, p_plan_key text default null, p_message text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g');
  v_id    uuid;
begin
  if p_privacy_notice_version is null then
    raise exception 'ต้องยอมรับการเก็บข้อมูลเพื่อติดต่อกลับก่อนส่ง' using errcode = 'P0001';
  end if;
  if p_plan_key is not null and not exists (select 1 from public.plans where key = p_plan_key) then
    raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001';
  end if;

  select id into v_id from public.sales_leads
   where phone = v_phone and created_at > now() - interval '1 day'
   order by created_at desc limit 1;
  if found then
    return v_id;
  end if;

  insert into public.sales_leads (shop_name, contact_name, phone, email, branch_count, plan_key, message, privacy_notice_version)
  values (trim(p_shop_name), trim(p_contact_name), v_phone, nullif(lower(trim(p_email)), ''), p_branch_count,
          p_plan_key, nullif(trim(p_message), ''), p_privacy_notice_version)
  returning id into v_id;

  -- Tell the platform admins in-app; no personal data in the notification itself.
  insert into public.notifications (user_id, kind, title, body, link)
  select ps.user_id, 'sales_lead', 'มีร้านขอให้ติดต่อกลับ', 'ร้านใหม่กรอกฟอร์มจากหน้าเว็บ', '/admin/leads'
    from public.platform_staff ps
   where ps.active and ps.role = 'admin';

  return v_id;
end $$;

revoke execute on function public.submit_sales_lead(text, text, text, int, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_sales_lead(text, text, text, int, text, text, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- Move along the pipeline (platform admin).
-- -----------------------------------------------------------------------------
create or replace function public.set_sales_lead_status(p_lead uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then
    raise exception 'เฉพาะผู้ดูแลระบบ' using errcode = 'PT403';
  end if;
  if p_status not in ('new', 'contacted', 'won', 'lost') then
    raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.sales_leads set status = p_status, updated_at = now() where id = p_lead;
  if not found then
    raise exception 'ไม่พบรายการนี้' using errcode = 'PT404';
  end if;
end $$;

revoke execute on function public.set_sales_lead_status(uuid, text) from public, anon;
grant execute on function public.set_sales_lead_status(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Retention: leads untouched for a year are deleted. Called by the daily purge job
-- (backlog R4); callable now by service_role for a manual run.
-- -----------------------------------------------------------------------------
create or replace function public.purge_sales_leads() returns int
language sql security definer set search_path = '' as $$
  with gone as (delete from public.sales_leads where updated_at < now() - interval '1 year' returning 1)
  select count(*)::int from gone
$$;

revoke execute on function public.purge_sales_leads() from public, anon, authenticated;
grant execute on function public.purge_sales_leads() to service_role;
