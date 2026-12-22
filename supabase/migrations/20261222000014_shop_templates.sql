-- Shop-type templates (requirement-form item 2).
--
-- A new shop starts from its type's template: menu categories, kitchen
-- stations for the first branch, and the bill policy (VAT, service charge,
-- who pays first, QR ordering). Shabu/buffet also gets a buffet package to
-- price before switching it on. The setup team then fills in the menu.
--
-- Also: an order taken without a table (e.g. a cafe customer who pays at the
-- counter and eats in) now gets its own counter party like takeaway, so it can
-- always be billed.

create table public.shop_templates (
  business_type   public.business_type primary key,
  name            text not null,
  description     text not null,
  categories      text[] not null,
  -- [{"key": "hot", "name": "ครัวร้อน"}]
  stations        jsonb not null check (jsonb_typeof(stations) = 'array'),
  -- Merged into branches.settings of the first branch.
  branch_settings jsonb not null default '{}',
  -- Optional buffet package, created switched off (price 0 until set).
  buffet          jsonb,
  sort            int not null default 0
);
alter table public.shop_templates enable row level security;
create policy "anyone signed in reads templates" on public.shop_templates for select to authenticated using (true);
revoke insert, update, delete on public.shop_templates from authenticated, anon;

insert into public.shop_templates (business_type, name, description, categories, stations, branch_settings, buffet, sort) values
  ('cafe', 'คาเฟ่ / ร้านกาแฟ',
   'สั่งและจ่ายที่เคาน์เตอร์ก่อน ทั้งทานที่ร้านและกลับบ้าน ใบสั่งไปบาร์เครื่องดื่ม ไม่เปิดสั่งผ่าน QR',
   array['กาแฟ', 'ชาและนม', 'เครื่องดื่มเย็น', 'เบเกอรี่และของหวาน'],
   '[{"key":"bar","name":"บาร์เครื่องดื่ม"},{"key":"pastry","name":"ครัวเบเกอรี่"}]',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0},"payTiming":{"dine_in":"before","takeaway":"before"},"qr":{"enabled":false}}',
   null, 1),
  ('made_to_order', 'อาหารตามสั่ง',
   'นั่งโต๊ะสั่งแล้วจ่ายทีหลัง ซื้อกลับจ่ายก่อน ลูกค้าสั่งเองผ่าน QR ได้ ใบสั่งแยกครัวร้อนกับเครื่องดื่ม',
   array['อาหารจานเดียว', 'กับข้าว', 'ต้มและแกง', 'เครื่องดื่ม'],
   '[{"key":"hot","name":"ครัวร้อน"},{"key":"bar","name":"เครื่องดื่ม"}]',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0},"payTiming":{"dine_in":"after","takeaway":"before"},"qr":{"enabled":true}}',
   null, 2),
  ('shabu', 'ชาบู / บุฟเฟต์',
   'เปิดโต๊ะตามแพ็กเกจบุฟเฟต์ จับเวลา สั่งเพิ่มผ่าน QR จ่ายตอนเช็กบิล มีค่าบริการ 10% ใบสั่งไปครัวจัดจานกับเครื่องดื่ม',
   array['น้ำซุป', 'เนื้อสัตว์', 'ทะเล', 'ผัก', 'ของทานเล่น', 'เครื่องดื่ม'],
   '[{"key":"prep","name":"ครัวจัดจาน"},{"key":"bar","name":"เครื่องดื่ม"}]',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0.1},"payTiming":{"dine_in":"after","takeaway":"before"},"qr":{"enabled":true}}',
   '{"name":"บุฟเฟต์มาตรฐาน","duration_minutes":120,"rules":{"round_minutes":15,"max_items_per_round":10}}', 3),
  ('other', 'ร้านอาหารทั่วไป',
   'นั่งโต๊ะจ่ายทีหลัง ซื้อกลับจ่ายก่อน ใบสั่งแยกครัวกับเครื่องดื่ม',
   array['อาหาร', 'เครื่องดื่ม'],
   '[{"key":"kitchen","name":"ครัว"},{"key":"bar","name":"เครื่องดื่ม"}]',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0},"payTiming":{"dine_in":"after","takeaway":"before"},"qr":{"enabled":true}}',
   null, 4);

-- Lay a template over a new shop. Only create_tenant calls it.
create or replace function app.apply_shop_template(
  p_tenant uuid, p_branch uuid, p_type public.business_type
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tpl public.shop_templates;
begin
  select * into tpl from public.shop_templates where business_type = p_type;
  if not found then
    return;
  end if;

  insert into public.menu_categories (tenant_id, name, sort)
  select p_tenant, c.name, c.ord::int
    from unnest(tpl.categories) with ordinality as c(name, ord);

  insert into public.kitchen_stations (tenant_id, branch_id, key, name, output)
  select p_tenant, p_branch, s ->> 'key', s ->> 'name', 'screen'
    from jsonb_array_elements(tpl.stations) s;

  update public.branches set settings = settings || tpl.branch_settings where id = p_branch;

  if tpl.buffet is not null then
    insert into public.buffet_packages (tenant_id, name, price_adult, duration_minutes, rules, active)
    values (p_tenant, tpl.buffet ->> 'name', 0, (tpl.buffet ->> 'duration_minutes')::int,
            coalesce(tpl.buffet -> 'rules', '{}'), false);
  end if;
end $$;
revoke execute on function app.apply_shop_template from public, anon, authenticated;

create or replace function public.create_tenant(
  p_name text, p_slug text, p_plan_key text, p_owner_email text,
  p_business_type public.business_type default 'other',
  p_first_branch_name text default 'สาขาหลัก',
  p_partner_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_branch uuid;
  v_token  uuid;
begin
  if p_partner_id is null and not app.is_platform_staff() then
    raise exception 'เฉพาะทีมงานหรือพาร์ตเนอร์สร้างร้านได้' using errcode = '42501';
  end if;
  if p_partner_id is not null and p_partner_id not in (select app.my_partner_ids()) then
    raise exception 'คุณไม่ได้อยู่ในพาร์ตเนอร์นี้' using errcode = '42501';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'ต้องใส่ชื่อร้าน';
  end if;
  if p_owner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'อีเมลเจ้าของร้านไม่ถูกต้อง';
  end if;

  insert into public.tenants (name, slug, plan_key, business_type, sold_by_partner_id, managed_by)
  values (trim(p_name), p_slug, p_plan_key, p_business_type, p_partner_id,
          case when p_partner_id is null then 'platform' else 'partner' end::public.tenant_manager)
  returning id into v_tenant;

  insert into public.branches (tenant_id, name, code)
  values (v_tenant, coalesce(nullif(trim(p_first_branch_name), ''), 'สาขาหลัก'), 'MAIN')
  returning id into v_branch;
  perform app.apply_shop_template(v_tenant, v_branch, p_business_type);

  insert into public.tenant_invitations (tenant_id, email, role_key, invited_by, setup_user_id, expires_at)
  values (v_tenant, lower(trim(p_owner_email)), 'owner', auth.uid(), auth.uid(), now() + interval '14 days')
  returning token into v_token;

  return jsonb_build_object('tenantId', v_tenant, 'invitationToken', v_token);
end $$;

create or replace function app.counter_label(p_channel public.order_channel, p_order uuid) returns text
language sql immutable set search_path = '' as $$
  select case p_channel when 'delivery' then 'เดลิเวอรี' when 'line' then 'LINE'
                        when 'dine_in' then 'ทานที่ร้าน' else 'กลับบ้าน' end
         || ' #' || upper(right(replace(p_order::text, '-', ''), 4))
$$;

create or replace function public.sync_orders(p_batch jsonb)
returns table (order_id uuid, inserted boolean)
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  o public.orders;
  prior public.orders;
begin
  if jsonb_typeof(p_batch) <> 'array' or jsonb_array_length(p_batch) > 100 then
    raise exception 'batch must be an array of at most 100 orders' using errcode = '22023';
  end if;

  for e in select * from jsonb_array_elements(p_batch) loop
    o := jsonb_populate_record(null::public.orders, e -> 'order');

    if o.id is null or o.tenant_id is null or o.branch_id is null or o.channel is null then
      raise exception 'order needs id, tenant_id, branch_id and channel' using errcode = '22023';
    end if;
    if not app.can_at(o.tenant_id, o.branch_id, 'order.write') then
      raise exception 'not allowed to take orders at this branch' using errcode = '42501';
    end if;

    -- Already stored: a resend. Acknowledge it whatever happened since.
    select * into prior from public.orders where id = o.id;
    if found then
      if prior.branch_id <> o.branch_id then
        raise exception 'order id already used' using errcode = '23505';
      end if;
      order_id := o.id;
      inserted := false;
      return next;
      continue;
    end if;

    if o.session_id is not null and not exists (
      select 1 from public.table_sessions s
       where s.id = o.session_id and s.branch_id = o.branch_id and s.status <> 'closed'
    ) then
      raise exception 'table session is not open at this branch' using errcode = 'P0001';
    end if;

    -- No table: the order gets its own counter party (eat-in at the counter
    -- too, e.g. a cafe that takes payment first), so it can always be billed.
    if o.session_id is null then
      insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, opened_by)
      values (o.id, o.tenant_id, o.branch_id, app.counter_label(o.channel, o.id), 1, auth.uid())
      on conflict (id) do nothing;
      o.session_id := o.id;
    end if;

    o.placed_by := auth.uid();
    o.status := 'open';
    order_id := o.id;
    inserted := app.store_order(o, e -> 'items');
    return next;
  end loop;
end $$;
