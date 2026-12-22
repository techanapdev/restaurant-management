-- Self sign-up: a restaurant creates its own account and a trial shop from the landing page,
-- without the setup team. Payment comes later (no provider chosen yet, see docs/backlog.md):
-- this only records when the trial ends; nothing is locked when it does.

alter table public.tenants
  add column trial_ends_at timestamptz,
  add column self_signup   boolean not null default false;

comment on column public.tenants.trial_ends_at is
  'End of the free trial for shops that signed up themselves; null for shops the setup team created.';

-- Length of the free trial. One place to change it.
create or replace function app.trial_days() returns int
language sql immutable set search_path = '' as $$ select 14 $$;
revoke execute on function app.trial_days() from public, anon;

-- -----------------------------------------------------------------------------
-- Start a trial shop as its owner. The caller must have a confirmed email, and may start
-- one self-service trial per account (more shops: ask the team, or pay first).
-- -----------------------------------------------------------------------------
create or replace function public.start_trial(
  p_name text,
  p_business_type public.business_type,
  p_plan_key text,
  p_first_branch_name text default 'สาขาหลัก'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := auth.uid();
  v_tenant uuid;
  v_branch uuid;
  v_slug   text;
  v_name   text := trim(coalesce(p_name, ''));
begin
  if v_user is null then
    raise exception 'เข้าสู่ระบบก่อน' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = v_user and email_confirmed_at is not null) then
    raise exception 'ยืนยันอีเมลก่อน แล้วค่อยเปิดร้าน' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'ใส่ชื่อร้าน ไม่เกิน 80 ตัวอักษร' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.plans where key = p_plan_key) then
    raise exception 'ไม่พบแพ็กเกจนี้' using errcode = 'P0001';
  end if;
  -- One open check per account at a time.
  perform pg_advisory_xact_lock(hashtextextended('start_trial:' || v_user::text, 0));
  if exists (select 1 from public.tenants where owner_user_id = v_user and self_signup) then
    raise exception 'บัญชีนี้เปิดร้านทดลองไปแล้ว ถ้าต้องการร้านเพิ่ม ติดต่อทีมงาน' using errcode = 'P0001';
  end if;

  loop
    v_slug := 'shop-' || substr(md5(gen_random_uuid()::text), 1, 10);
    exit when not exists (select 1 from public.tenants where slug = v_slug);
  end loop;

  insert into public.tenants (name, slug, plan_key, business_type, owner_user_id, status, managed_by, self_signup, trial_ends_at)
  values (v_name, v_slug, p_plan_key, p_business_type, v_user, 'trial', 'platform', true,
          now() + make_interval(days => app.trial_days()))
  returning id into v_tenant;   -- tenants_sync_owner gives the caller the owner role

  insert into public.branches (tenant_id, name, code)
  values (v_tenant, coalesce(nullif(trim(p_first_branch_name), ''), 'สาขาหลัก'), 'MAIN')
  returning id into v_branch;
  perform app.apply_shop_template(v_tenant, v_branch, p_business_type);

  insert into public.notifications (user_id, kind, title, body, link)
  select ps.user_id, 'trial_started', 'มีร้านสมัครทดลองใช้เอง', 'ร้านใหม่เปิดทดลองจากหน้าเว็บ', '/admin'
    from public.platform_staff ps
   where ps.active and ps.role = 'admin';

  return jsonb_build_object('tenantId', v_tenant, 'branchId', v_branch);
end $$;

revoke execute on function public.start_trial(text, public.business_type, text, text) from public, anon;
grant execute on function public.start_trial(text, public.business_type, text, text) to authenticated;
