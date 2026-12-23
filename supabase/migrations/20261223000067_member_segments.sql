-- Send news and coupons to a group of members instead of everyone: born in a month, of a gender,
-- or by when they last ate here. A segment only narrows who already may get a message
-- (on LINE, agreed to news and offers): app.line_post_audience and app.line_coupon_audience stay the rule.
-- Segment: {"birthMonth": 1-12, "gender": "female|male|other", "cameWithin": days, "awayFor": days}; null = everyone.

/** Refuse a segment we do not understand: a dropped filter would send to more people than the shop chose. */
create or replace function app.check_segment(p_tenant uuid, p_segment jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  k text;
  v text;
  ok boolean;
begin
  if p_segment is null then return; end if;
  if jsonb_typeof(p_segment) <> 'object' then raise exception 'กลุ่มที่เลือกไม่ถูกต้อง' using errcode = 'P0001'; end if;
  for k, v in select * from jsonb_each_text(p_segment) loop
    ok := case
      when k = 'birthMonth' then v ~ '^([1-9]|1[0-2])$'
      when k = 'gender' then v in ('female', 'male', 'other')
      when k in ('cameWithin', 'awayFor') then v ~ '^[1-9][0-9]{0,2}$'
      else false end;
    if ok is not true then
      raise exception 'กลุ่มที่เลือกไม่ถูกต้อง' using errcode = 'P0001';
    end if;
  end loop;
  -- Counting a group would tell its birthdays and genders: only for those who may see them.
  if p_segment ?| array['birthMonth', 'gender'] and p_tenant not in (select app.my_brand_tenant_ids('member.manage')) then
    raise exception 'ไม่มีสิทธิ์เลือกกลุ่มจากข้อมูลสมาชิก' using errcode = 'PT403';
  end if;
end $$;

create or replace function app.came_since(p_tenant uuid, p_customer uuid, p_since timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bills b where b.customer_id = p_customer and b.tenant_id = p_tenant
                    and b.status = 'paid' and b.voided_at is null and b.closed_at >= p_since)
$$;

/** Is this customer of the shop in the (checked) segment? A visit is a bill paid and not cancelled. */
create or replace function app.in_segment(p_tenant uuid, p_customer uuid, p_segment jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_segment is null or (
    (not p_segment ?| array['birthMonth', 'gender'] or exists (
      select 1 from public.customer_profiles f
       where f.customer_id = p_customer and f.tenant_id = p_tenant
         and (not p_segment ? 'birthMonth' or extract(month from f.birthday) = (p_segment ->> 'birthMonth')::int)
         and (not p_segment ? 'gender' or f.gender = p_segment ->> 'gender')))
    and (not p_segment ? 'cameWithin' or app.came_since(p_tenant, p_customer, now() - make_interval(days => (p_segment ->> 'cameWithin')::int)))
    -- Someone who joined after that day has not been away that long.
    and (not p_segment ? 'awayFor' or (
      not app.came_since(p_tenant, p_customer, now() - make_interval(days => (p_segment ->> 'awayFor')::int))
      and exists (select 1 from public.customers c where c.id = p_customer and c.tenant_id = p_tenant
                    and c.first_seen_at < now() - make_interval(days => (p_segment ->> 'awayFor')::int)))))
$$;

-- The same four functions with a segment; dropped first, as a second version would make calls ambiguous.
drop function public.line_post_status(uuid);
drop function public.queue_line_post(uuid);
drop function public.line_coupon_status(uuid);
drop function public.queue_line_coupons(uuid);

CREATE OR REPLACE FUNCTION public.line_post_status(p_post uuid, p_segment jsonb DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.member_posts := app.own_member_post(p_post);
begin
  perform app.check_segment(p.tenant_id, p_segment);
  return (select jsonb_build_object(
      'connected', exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null),
      'eligible', (select count(*) from app.line_post_audience(p) a where app.in_segment(p.tenant_id, a, p_segment)),
      'waiting', count(*) filter (where status in ('queued', 'sending')), 'sent', count(*) filter (where status = 'sent'),
      'failed', count(*) filter (where status = 'failed'), 'skipped', count(*) filter (where status = 'skipped'), 'lastSentAt', max(sent_at))
    from public.line_post_sends where post_id = p.id);
end $function$;

CREATE OR REPLACE FUNCTION public.queue_line_post(p_post uuid, p_segment jsonb DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.member_posts := app.own_member_post(p_post);
  n int;
begin
  perform app.check_segment(p.tenant_id, p_segment);
  if not p.active or p.ends_at <= now() then raise exception 'ประกาศนี้ปิดหรือหมดเวลาแล้ว' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null) then
    raise exception 'เชื่อม LINE Messaging API ก่อนส่ง' using errcode = 'P0001';
  end if;
  insert into public.line_post_sends (tenant_id, post_id, customer_id)
  select p.tenant_id, p.id, a from app.line_post_audience(p) a where app.in_segment(p.tenant_id, a, p_segment) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.line_coupon_status(p_promotion uuid, p_segment jsonb DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.promotions := app.coupon_promotion(p_promotion);
begin
  perform app.check_segment(p.tenant_id, p_segment);
  return (
    select jsonb_build_object(
      'connected', exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null),
      'eligible', (select count(*) from app.line_coupon_audience(p) a where app.in_segment(p.tenant_id, a, p_segment)),
      'waiting', count(*) filter (where status in ('queued', 'sending')),
      'sent', count(*) filter (where status = 'sent'),
      'failed', count(*) filter (where status = 'failed'),
      'skipped', count(*) filter (where status = 'skipped'),
      'lastSentAt', max(sent_at))
      from public.line_coupon_sends where promotion_id = p.id);
end $function$;

CREATE OR REPLACE FUNCTION public.queue_line_coupons(p_promotion uuid, p_segment jsonb DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p       public.promotions := app.coupon_promotion(p_promotion);
  problem text;
  who     uuid;
  v       text;
  v_code  uuid;
  n       int := 0;
begin
  perform app.check_segment(p.tenant_id, p_segment);
  perform 1 from public.promotions where id = p.id for update; -- two presses never send twice
  if not p.active then problem := 'โปรโมชันนี้ปิดอยู่';
  elsif p.ends_at <= now() then problem := 'โปรโมชันนี้หมดเวลาแล้ว';
  elsif not exists (select 1 from public.line_settings where tenant_id = p.tenant_id and message_secret_id is not null) then
    problem := 'ร้านยังไม่ได้เชื่อม LINE Messaging API';
  end if;
  if problem is not null then raise exception '%', problem using errcode = 'P0001'; end if;

  for who in select a from app.line_coupon_audience(p) a where app.in_segment(p.tenant_id, a, p_segment) limit 500 loop
    loop
      v := 'C' || app.random_code(7);
      exit when not exists (select 1 from public.promotion_codes where tenant_id = p.tenant_id and code = v);
    end loop;
    insert into public.promotion_codes (tenant_id, promotion_id, code, customer_id, max_uses, source)
    values (p.tenant_id, p.id, v, who, 1, 'batch') returning id into v_code;
    insert into public.line_coupon_sends (tenant_id, promotion_id, customer_id, code_id) values (p.tenant_id, p.id, who, v_code);
    n := n + 1;
  end loop;
  if n = 0 then
    raise exception 'ไม่มีสมาชิกที่ส่งให้ได้ (ต้องอยู่ในกลุ่มที่เลือก เชื่อม LINE ยินยอมรับข่าวสาร และยังไม่มีคูปองนี้)' using errcode = 'P0001';
  end if;
  return n;
end $function$;

revoke execute on function app.check_segment, app.in_segment, app.came_since from public, anon, authenticated;
revoke execute on function public.line_post_status, public.queue_line_post, public.line_coupon_status, public.queue_line_coupons from public, anon;
grant execute on function public.line_post_status, public.queue_line_post, public.line_coupon_status, public.queue_line_coupons to authenticated;
