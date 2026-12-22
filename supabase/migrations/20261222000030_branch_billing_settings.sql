-- Branch bill policy as one checked call, instead of editing branches.settings
-- JSON by hand.
--
-- Writes only these keys of branches.settings, in the shapes their readers
-- already expect:
--   billing        {vatMode, vatRate, serviceChargeRate}  app.bill_policy(), web BillingSettings / computeBill
--   payTiming      {dine_in, takeaway}: 'before' | 'after' web PayTimingSettings / counterPayTiming
--   paymentMethods ["cash","promptpay","card","transfer"]  checkout payment panel (unset = all)
-- Service charge applies to every bill of the branch (bill math has no per-channel
-- rate); this function does not change how bills are computed. It never touches
-- settings.payment (the PromptPay / bank account), which stays owner-only after
-- opening through app.guard_branch_payout().

create or replace function public.set_branch_billing(p_branch uuid, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b        public.branches;
  v_bill   jsonb := coalesce(p_settings -> 'billing', 'null');
  v_timing jsonb := coalesce(p_settings -> 'payTiming', 'null');
  v_pm     jsonb := coalesce(p_settings -> 'paymentMethods', 'null');
  v_mode   text;
  v_vat    numeric;
  v_sc     numeric;
  v_dine   text;
  v_take   text;
  v_methods text[];
  clean    jsonb;
begin
  select * into b from public.branches where id = p_branch;
  if not found or not app.can_at(b.tenant_id, b.id, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(b.tenant_id, b.id, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่านโยบายบิลของสาขานี้' using errcode = 'PT403';
  end if;

  -- VAT and service charge
  if jsonb_typeof(v_bill) is distinct from 'object' then
    raise exception 'ข้อมูลภาษีและค่าบริการไม่ครบ';
  end if;
  v_mode := v_bill ->> 'vatMode';
  if v_mode is null or v_mode not in ('none', 'inclusive', 'exclusive') then
    raise exception 'รูปแบบ VAT ไม่ถูกต้อง';
  end if;
  if jsonb_typeof(v_bill -> 'vatRate') is distinct from 'number'
     or jsonb_typeof(v_bill -> 'serviceChargeRate') is distinct from 'number' then
    raise exception 'อัตรา VAT และค่าบริการต้องเป็นตัวเลข';
  end if;
  v_vat := (v_bill ->> 'vatRate')::numeric;
  v_sc  := (v_bill ->> 'serviceChargeRate')::numeric;
  if v_vat < 0 or v_vat > 0.10 or v_vat <> round(v_vat, 4) then
    raise exception 'อัตรา VAT ต้องอยู่ระหว่าง 0-10%%';
  end if;
  if v_sc < 0 or v_sc > 0.20 or v_sc <> round(v_sc, 4) then
    raise exception 'ค่าบริการต้องอยู่ระหว่าง 0-20%%';
  end if;

  -- Who pays first at the counter
  if jsonb_typeof(v_timing) is distinct from 'object' then
    raise exception 'ข้อมูลการชำระก่อน/หลังไม่ครบ';
  end if;
  v_dine := v_timing ->> 'dine_in';
  v_take := v_timing ->> 'takeaway';
  if v_dine is null or v_dine not in ('before', 'after') or v_take is null or v_take not in ('before', 'after') then
    raise exception 'การชำระก่อน/หลังต้องเป็น "ก่อน" หรือ "หลัง"';
  end if;

  -- Accepted payment methods ('other' is for imported history only)
  if jsonb_typeof(v_pm) is distinct from 'array' or jsonb_array_length(v_pm) = 0 then
    raise exception 'เลือกวิธีรับชำระอย่างน้อย 1 วิธี';
  end if;
  if exists (select 1 from jsonb_array_elements(v_pm) e
              where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('cash', 'promptpay', 'card', 'transfer')) then
    raise exception 'วิธีรับชำระไม่ถูกต้อง';
  end if;
  -- Canonical order, no duplicates.
  select array_agg(m order by array_position(array['cash', 'promptpay', 'card', 'transfer'], m)) into v_methods
    from (select distinct e #>> '{}' as m from jsonb_array_elements(v_pm) e) x;

  clean := jsonb_build_object(
    'billing', coalesce(b.settings -> 'billing', '{}')
               || jsonb_build_object('vatMode', v_mode, 'vatRate', v_vat, 'serviceChargeRate', v_sc),
    'payTiming', jsonb_build_object('dine_in', v_dine, 'takeaway', v_take),
    'paymentMethods', to_jsonb(v_methods));

  update public.branches set settings = coalesce(settings, '{}') || clean where id = p_branch;
  return clean;
end $$;

revoke execute on function public.set_branch_billing(uuid, jsonb) from public, anon;
grant execute on function public.set_branch_billing(uuid, jsonb) to authenticated;
