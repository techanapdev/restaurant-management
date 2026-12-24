-- New branches: a visit's first sticker order waits until staff accept it.
-- (Ordering from a sticker already needs an open table: app.qr_context, notice 'not_open'.)
-- Every way of making a branch starts from the shop's template, so the default lives there.
-- Branches that exist keep what they have.
update public.shop_templates
   set branch_settings = jsonb_set(branch_settings, '{qr}', coalesce(branch_settings -> 'qr', '{}') || '{"confirmFirst": true}');

-- A further branch copies the first one's QR settings; what that branch never chose comes from the template.
CREATE OR REPLACE FUNCTION public.create_branch(p_tenant uuid, p_name text, p_code text DEFAULT NULL::text, p_address text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name    text := app.clean_branch_name(p_name);
  v_code    text := nullif(upper(trim(coalesce(p_code, ''))), '');
  v_address text := nullif(left(trim(coalesce(p_address, '')), 300), '');
  src       public.branches;
  tpl       public.shop_templates;
  v_branch  uuid;
  n         int;
begin
  perform app.assert_branch_manager(p_tenant);
  perform app.assert_branch_room(p_tenant);

  if v_code is not null then
    if v_code !~ '^[A-Z0-9_-]{1,20}$' then
      raise exception 'รหัสสาขาใช้ได้เฉพาะ A-Z 0-9 - _ ไม่เกิน 20 ตัว' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.branches where tenant_id = p_tenant and upper(code) = v_code) then
      raise exception 'รหัสสาขา % มีอยู่แล้ว' , v_code using errcode = 'P0001';
    end if;
  else
    -- B02, B03, ... skipping codes already taken.
    select count(*)::int + 1 into n from public.branches where tenant_id = p_tenant;
    loop
      v_code := 'B' || lpad(n::text, 2, '0');
      exit when not exists (select 1 from public.branches where tenant_id = p_tenant and upper(code) = v_code);
      n := n + 1;
    end loop;
  end if;

  -- The shop's first branch (the one create_tenant made), preferring an active one.
  select * into src from public.branches
   where tenant_id = p_tenant order by active desc, created_at, id limit 1;
  select st.* into tpl from public.shop_templates st
    join public.tenants t on t.business_type = st.business_type where t.id = p_tenant;

  insert into public.branches (tenant_id, name, code, address, timezone, settings)
  values (p_tenant, v_name, v_code, v_address, coalesce(src.timezone, 'Asia/Bangkok'),
          coalesce(tpl.branch_settings, '{}')
          || jsonb_strip_nulls(jsonb_build_object(
               'billing', src.settings -> 'billing',
               'payTiming', src.settings -> 'payTiming',
               'qr', coalesce(tpl.branch_settings -> 'qr', '{}') || coalesce(nullif(src.settings -> 'qr', 'null'), '{}'))))
  returning id into v_branch;

  if exists (select 1 from public.kitchen_stations where branch_id = src.id) then
    insert into public.kitchen_stations (tenant_id, branch_id, key, name, output)
    select p_tenant, v_branch, ks.key, ks.name, 'screen'
      from public.kitchen_stations ks where ks.branch_id = src.id;
  elsif tpl.stations is not null then
    insert into public.kitchen_stations (tenant_id, branch_id, key, name, output)
    select p_tenant, v_branch, s ->> 'key', s ->> 'name', 'screen'
      from jsonb_array_elements(tpl.stations) s;
  end if;

  return jsonb_build_object('id', v_branch, 'code', v_code, 'name', v_name);
end $function$;
