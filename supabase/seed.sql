-- Local development seed. Every demo user's password is: password123
-- Never run against production.

-- Demo users ---------------------------------------------------------------
do $$
declare
  u record;
begin
  for u in select * from (values
    ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin@demo.local',   'Platform Admin'),
    ('a0000000-0000-0000-0000-000000000002'::uuid, 'owner@demo.local',   'คุณเจ้าของ'),
    ('a0000000-0000-0000-0000-000000000003'::uuid, 'manager@demo.local', 'ผู้จัดการสยาม'),
    ('a0000000-0000-0000-0000-000000000004'::uuid, 'cashier@demo.local', 'แคชเชียร์สยาม'),
    ('a0000000-0000-0000-0000-000000000005'::uuid, 'setup@demo.local',   'ทีมเซตอัป'),
    -- PIN-only staff: internal address, signs in on a registered device with PIN 258046.
    ('a0000000-0000-0000-0000-000000000006'::uuid, 'pin-a0000000-0000-0000-0000-000000000006@pin.local', 'น้องมิว'),
    ('a0000000-0000-0000-0000-000000000007'::uuid, 'partner@demo.local', 'พาร์ตเนอร์ภาคเหนือ'),
    ('a0000000-0000-0000-0000-000000000008'::uuid, 'shabu@demo.local',   'เจ้าของชาบูนางนวล')
  ) as t(id, email, display_name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
            extensions.crypt('password123', extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', u.display_name),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
  end loop;
end $$;

insert into public.platform_staff (user_id, role) values
  ('a0000000-0000-0000-0000-000000000001', 'admin'),
  ('a0000000-0000-0000-0000-000000000005', 'setup');

-- Demo tenant: 2 branches ------------------------------------------------
insert into public.tenants (id, name, slug, plan_key, business_type, owner_user_id, theme, vat_registered)
values ('b0000000-0000-0000-0000-000000000001', 'ครัวบ้านสวน', 'baan-suan', 'pro', 'made_to_order',
        'a0000000-0000-0000-0000-000000000002', '{"preset":"classic"}', true);

insert into public.branches (id, tenant_id, name, code, settings) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'สาขาสยาม', 'SIAM',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0},"payTiming":{"dine_in":"after","takeaway":"before"},"payment":{"promptPayId":"0812345678"},"tax":{"branchCode":"00000","address":"99 ถนนพระราม 1 แขวงปทุมวัน เขตปทุมวัน กรุงเทพฯ 10330"}}'),
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'สาขาอารีย์', 'ARI',
   '{"billing":{"vatMode":"inclusive","vatRate":0.07,"serviceChargeRate":0.1}}');

insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'branch_manager', 'c0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', 'cashier',        'c0000000-0000-0000-0000-000000000001');

-- Menu -----------------------------------------------------------------------
insert into public.menu_categories (id, tenant_id, name, sort) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'อาหารจานเดียว', 1),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'เครื่องดื่ม', 2);

insert into public.menu_items (id, tenant_id, category_id, name, price, station_key) values
  ('e0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'ผัดไทยกุ้งสด', 89, 'hot'),
  ('e0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'ข้าวกะเพราหมูกรอบ', 75, 'hot'),
  ('e0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'ต้มยำกุ้งน้ำข้น', 159, 'hot'),
  ('e0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'ชาไทยเย็น', 45, 'bar'),
  ('e0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'น้ำเปล่า', 15, 'bar');

-- Takeaway / delivery prices (empty = same as dine-in) and the box fee as its own item.
update public.menu_items set takeaway_price = 80, delivery_price = 95 where id = 'e0000000-0000-0000-0000-000000000002';
update public.menu_items set delivery_price = 105 where id = 'e0000000-0000-0000-0000-000000000001';
insert into public.menu_items (id, tenant_id, category_id, name, price, station_key) values
  ('e0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000001', null, 'ค่ากล่อง', 5, null);

-- Ari charges more for Tom Yum.
insert into public.menu_item_branch_overrides (tenant_id, branch_id, menu_item_id, price) values
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000003', 179);

-- Modifiers: sweetness (pick 1) on Thai tea; spice (pick 1) and toppings (0-2, priced) on stir-fries.
insert into public.modifier_groups (id, tenant_id, name, min_select, max_select, sort) values
  ('d1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'ความหวาน', 1, 1, 1),
  ('d1000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'ความเผ็ด', 1, 1, 2),
  ('d1000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'ท็อปปิ้ง', 0, 2, 3);
insert into public.modifier_options (id, tenant_id, group_id, name, price_delta, sort) values
  ('d2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'หวานปกติ', 0, 1),
  ('d2000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'หวานน้อย', 0, 2),
  ('d2000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ไม่หวาน', 0, 3),
  ('d2000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 'ไม่เผ็ด', 0, 1),
  ('d2000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 'เผ็ดน้อย', 0, 2),
  ('d2000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 'เผ็ดมาก', 0, 3),
  ('d2000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003', 'ไข่ดาว', 10, 1),
  ('d2000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003', 'ไข่เจียว', 15, 2),
  ('d2000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003', 'พิเศษ (เพิ่มเนื้อ)', 20, 3);
insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id, sort) values
  ('b0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001', 1),
  ('b0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 1),
  ('b0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000003', 2),
  ('b0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003', 2);

insert into public.kitchen_stations (tenant_id, branch_id, key, name, output, printer) values
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'hot', 'ครัวร้อน', 'both', '{"kind":"escpos-network","host":"192.168.1.50","port":9100}'),
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'bar', 'บาร์น้ำ', 'printer', '{"kind":"escpos-network","host":"192.168.1.51","port":9100}'),
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'hot', 'ครัวร้อน', 'screen', null),
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'bar', 'บาร์น้ำ', 'screen', null);

insert into public.dining_tables (tenant_id, branch_id, label, zone, seats)
select 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'T' || n, case when n <= 6 then 'ในร้าน' else 'ระเบียง' end, 4
  from generate_series(1, 10) n;
-- Siam's floor plan, drawn to scale in cm: dining room on the left, terrace on the right.
insert into public.floor_areas (id, tenant_id, branch_id, name, width_cm, height_cm)
values ('f3000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
        'c0000000-0000-0000-0000-000000000001', 'ชั้น 1', 1600, 1000);
insert into public.floor_elements (tenant_id, branch_id, area_id, kind, label, color, x, y, w, h, rotation, sort)
select 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
       'f3000000-0000-0000-0000-000000000001', kind::public.floor_element_kind, label, color, x, y, w, h, rotation,
       row_number() over ()
  from (values
    ('zone',     'ในร้าน',     '#fef3c7',  550,  500, 1100, 1000, 0),
    ('zone',     'ระเบียง',    '#dcfce7', 1350,  500,  500, 1000, 0),
    ('kitchen',  'ครัว',        null,      250,  120,  500,  240, 0),
    ('bar',      'บาร์น้ำ',     null,      680,   80,  220,  120, 0),
    ('restroom', 'ห้องน้ำ',     null,      980,  120,  200,  240, 0),
    ('counter',  'แคชเชียร์',  null,      850,  900,  260,   80, 0),
    ('door',     'ทางเข้า',    null,      500,  995,  160,   10, 0),
    ('window',   null,          null,     1100,  450,   12,  700, 0),
    ('door',     null,          null,     1100,  880,   12,  120, 0),
    ('plant',    null,          null,     1560,   40,   60,   60, 0),
    ('plant',    null,          null,     1560,  960,   60,   60, 0)
  ) as v(kind, label, color, x, y, w, h, rotation);
update public.dining_tables t
   set area_id = 'f3000000-0000-0000-0000-000000000001',
       layout = case when n <= 6
         then jsonb_build_object('shape', 'rect', 'x', 200 + ((n - 1) % 3) * 260, 'y', 450 + ((n - 1) / 3) * 250,
                                 'w', 120, 'h', 80, 'rotation', 0)
         else jsonb_build_object('shape', 'round', 'x', 1240 + ((n - 7) % 2) * 220, 'y', 250 + ((n - 7) / 2) * 350,
                                 'w', 90, 'h', 90, 'rotation', 0) end
  from (select id, substr(label, 2)::int as n from public.dining_tables
         where branch_id = 'c0000000-0000-0000-0000-000000000001') x
 where t.id = x.id;

insert into public.dining_tables (tenant_id, branch_id, label, zone, seats)
select 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'T' || n, null, 4
  from generate_series(1, 8) n;

-- seed: activity begin (the hosted demo leaves this out: tools/demo/day.sql has more)
-- Some activity today at Siam: 12 paid bills, 2 open tables, items in the kitchen.
do $$
declare
  i int;
  v_session uuid; v_order uuid; v_bill uuid;
  v_tenant constant uuid := 'b0000000-0000-0000-0000-000000000001';
  v_branch uuid;
  v_total numeric;
begin
  for i in 1..16 loop
    v_branch := case when i % 4 = 0 then 'c0000000-0000-0000-0000-000000000002'::uuid
                     else 'c0000000-0000-0000-0000-000000000001'::uuid end;
    v_session := gen_random_uuid(); v_order := gen_random_uuid(); v_bill := gen_random_uuid();
    insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, status, opened_at, closed_at)
    values (v_session, v_tenant, v_branch, 'T' || ((i % 10) + 1), 1 + i % 4,
            case when i > 14 then 'open' else 'closed' end::public.session_status,
            now() - make_interval(mins => 30 + i * 10),
            case when i > 14 then null else now() - make_interval(mins => i * 10) end);
    -- Seat the still-open parties at their table, as the floor plan would.
    if i > 14 then
      insert into public.table_session_tables (tenant_id, session_id, table_id)
      select v_tenant, v_session, t.id from public.dining_tables t
       where t.branch_id = v_branch and t.label = 'T' || ((i % 10) + 1);
    end if;
    insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at, created_at)
    values (v_order, v_tenant, v_branch, v_session, 'dine_in', now() - make_interval(mins => 25 + i * 10),
            now() - make_interval(mins => 25 + i * 10));
    insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, station_key, status, created_at)
    select gen_random_uuid(), v_tenant, v_branch, v_order, mi.id, mi.name, 1 + (i + k) % 2, mi.price, mi.station_key,
           case when i > 14 then (array['sent','preparing','ready'])[1 + k % 3] else 'served' end::public.order_item_status,
           now() - make_interval(mins => 25 + i * 10)
      from generate_series(0, 2) k
      join public.menu_items mi on mi.id = ('e0000000-0000-0000-0000-00000000000' || (1 + (i + k) % 5))::uuid;
    if i <= 14 then
      select sum(qty * unit_price) into v_total from public.order_items where order_id = v_order;
      insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, vat, total, opened_at, closed_at)
      values (v_bill, v_tenant, v_branch, v_session, 'paid', v_total, round(v_total * 7 / 107, 2), v_total,
              now() - make_interval(mins => 20 + i * 10), now() - make_interval(mins => i * 10));
      insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, confirmed_at)
      values (gen_random_uuid(), v_tenant, v_branch, v_bill,
              case when i % 2 = 0 then 'promptpay' else 'cash' end::public.payment_method, v_total, 'confirmed', now());
    end if;
  end loop;
end $$;

-- Two weeks of history for the dashboards' trend charts: lunch and dinner peaks, busier
-- weekends, Ari smaller than Siam, payments by cash, PromptPay, card and transfer.
do $$
declare
  d int; n int; b int; h int;
  v_session uuid; v_order uuid; v_bill uuid;
  v_tenant constant uuid := 'b0000000-0000-0000-0000-000000000001';
  v_branch uuid;
  v_day timestamptz; v_at timestamptz;
  v_total numeric;
  v_hours constant int[] := array[11, 12, 12, 13, 13, 14, 17, 18, 18, 19, 19, 20, 21];
begin
  for d in 1..13 loop
    v_day := (date_trunc('day', now() at time zone 'Asia/Bangkok') - make_interval(days => d)) at time zone 'Asia/Bangkok';
    for b in 1..2 loop
      v_branch := ('c0000000-0000-0000-0000-00000000000' || b)::uuid;
      n := case when b = 1 then 14 else 7 end
           + case when extract(isodow from v_day at time zone 'Asia/Bangkok') >= 6 then 6 else 0 end
           + (d * 7 + b * 3) % 5;
      for i in 1..n loop
        h := v_hours[1 + (d * 5 + i * 3 + b) % array_length(v_hours, 1)];
        v_at := v_day + make_interval(hours => h, mins => (i * 17 + d * 7) % 60);
        v_session := gen_random_uuid(); v_order := gen_random_uuid(); v_bill := gen_random_uuid();
        insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, status, opened_at, closed_at)
        values (v_session, v_tenant, v_branch, 'T' || (1 + i % 8), 1 + (i + d) % 4, 'closed', v_at - interval '50 minutes', v_at);
        insert into public.orders (id, tenant_id, branch_id, session_id, channel, client_created_at, created_at)
        values (v_order, v_tenant, v_branch, v_session, 'dine_in', v_at - interval '45 minutes', v_at - interval '45 minutes');
        insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, station_key, status, created_at)
        select gen_random_uuid(), v_tenant, v_branch, v_order, mi.id, mi.name, 1 + (i + k + d) % 2, mi.price, mi.station_key,
               'served', v_at - interval '45 minutes'
          from generate_series(0, 1 + (i + d) % 3) k
          join public.menu_items mi on mi.id = ('e0000000-0000-0000-0000-00000000000' || (1 + (i * 2 + k + d) % 5))::uuid;
        select sum(qty * unit_price) into v_total from public.order_items where order_id = v_order;
        insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, vat, total, opened_at, closed_at)
        values (v_bill, v_tenant, v_branch, v_session, 'paid', v_total, round(v_total * 7 / 107, 2), v_total,
                v_at - interval '50 minutes', v_at);
        insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, confirmed_at, created_at)
        values (gen_random_uuid(), v_tenant, v_branch, v_bill,
                (array['promptpay','cash','promptpay','card','cash','promptpay','transfer'])[1 + (i + d) % 7]::public.payment_method,
                v_total, 'confirmed', v_at, v_at);
      end loop;
    end loop;
  end loop;
end $$;
-- seed: activity end

-- Tax details for full tax invoices (demo values; the tax id passes the check digit).
update public.tenants set legal_name = 'บริษัท ครัวบ้านสวน จำกัด', tax_id = '0105555123450'
 where id = 'b0000000-0000-0000-0000-000000000001';

-- Buffet: 2 hours, 349 at weekends, 50 baht per started 15 min overtime after 10 min grace,
-- customers order up to 6 dishes per 15-minute round by QR, leftovers 50 baht per 100 g.
-- Ari charges 279 on weekdays.
insert into public.buffet_packages (id, tenant_id, name, price_adult, price_child, weekend_price_adult, duration_minutes, rules)
values ('f2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'บุฟเฟต์อาหารจานเดียว',
        299, 159, 349, 120,
        '{"overtime_fee_per_15min":50,"grace_minutes":10,"round_minutes":15,"max_items_per_round":6,"leftover_fee_per_100g":50}');
insert into public.buffet_package_branch_prices (tenant_id, branch_id, package_id, price_adult)
values ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000001', 279);
insert into public.buffet_package_items (tenant_id, package_id, menu_item_id)
select 'b0000000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', id
  from public.menu_items where id in ('e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002',
                                      'e0000000-0000-0000-0000-000000000005');

-- One PromptPay transfer waiting for the cashier to confirm.
insert into public.bills (id, tenant_id, branch_id, status, subtotal, total)
values ('f0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'open', 164, 164);
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount)
values ('f1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
        'f0000000-0000-0000-0000-000000000001', 'promptpay', 164);

-- The demo shop has been open for a month: payout details are now the owner's alone.
update public.tenants set opened_at = now() - interval '30 days', opened_by = 'a0000000-0000-0000-0000-000000000002', status = 'active'
 where id = 'b0000000-0000-0000-0000-000000000001';

-- A second, partner-sold tenant so the platform dashboard has more than one row.
insert into public.partners (id, name, commission_rate) values ('90000000-0000-0000-0000-000000000001', 'ทีมขายภาคเหนือ', 0.2);
insert into public.tenants (id, name, slug, plan_key, business_type, sold_by_partner_id, managed_by, status)
values ('b0000000-0000-0000-0000-000000000002', 'ชาบูนางนวล', 'shabu-nangnuan', 'starter', 'shabu',
        '90000000-0000-0000-0000-000000000001', 'partner', 'trial');
insert into public.branches (id, tenant_id, name, code) values
  ('c0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', 'สาขาเชียงใหม่', 'CNX');

-- The partner's own account: it opened that shop, and its owner let it in for 30 days to set things up.
-- seed: partner begin
insert into public.partner_members (partner_id, user_id) values ('90000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000007');
update public.tenants set owner_user_id = 'a0000000-0000-0000-0000-000000000008' where id = 'b0000000-0000-0000-0000-000000000002';
select app.apply_shop_template('b0000000-0000-0000-0000-000000000002', (select id from public.branches where tenant_id = 'b0000000-0000-0000-0000-000000000002' limit 1), 'shabu');
insert into public.tenant_invitations (id, tenant_id, email, role_key, invited_by, setup_user_id, expires_at, accepted_at, accepted_by) values
  ('91000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'shabu@demo.local', 'owner',
   'a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', now() + interval '14 days', now(), 'a0000000-0000-0000-0000-000000000008');
insert into public.support_grants (tenant_id, user_id, role_key, reason, granted_by, expires_at, invitation_id) values
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000007', 'brand_manager', 'เจ้าของยินยอมให้ตั้งค่าร้านตอนรับคำเชิญ',
   'a0000000-0000-0000-0000-000000000008', now() + interval '30 days', '91000000-0000-0000-0000-000000000001');
insert into public.contact_channels (partner_id, phone, email) values
  ('90000000-0000-0000-0000-000000000001', '0800000090', 'partner@demo.local');
-- One request from that shop to its partner, and two from the landing page to us (made-up people).
insert into public.sales_leads (tenant_id, partner_id, topic, created_by, shop_name, contact_name, email, plan_key, message) values
  ('b0000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000001', 'branches', 'a0000000-0000-0000-0000-000000000008',
   'ชาบูนางนวล', 'เจ้าของชาบูนางนวล', 'shabu@demo.local', 'starter', 'จะเปิดสาขาที่สองเดือนหน้า');
insert into public.sales_leads (shop_name, contact_name, phone, email, branch_count, plan_key, message, privacy_notice_version, created_at) values
  ('Mali Cafe', 'คุณมะลิ (เดโม)', '0800000091', 'mali@demo.local', 1, 'starter', 'เปิดร้านกาแฟเดือนหน้า อยากเห็นตัวอย่าง', 'lead-2026-12', now() - interval '2 hours'),
  ('ก๋วยเตี๋ยวลุงชัย', 'คุณชัย (เดโม)', '0800000092', null, 4, null, null, 'lead-2026-12', now() - interval '1 day');
-- seed: partner end

-- A few customers (as if they had come in through LINE; no pictures in the demo).
insert into public.customers (tenant_id, line_user_id, display_name, phone, first_seen_at, last_seen_at) values
  ('b0000000-0000-0000-0000-000000000001', 'U' || md5('demo-1'), 'คุณนิดา', '0812345001', now() - interval '40 days', now() - interval '1 day'),
  ('b0000000-0000-0000-0000-000000000001', 'U' || md5('demo-2'), 'คุณต้น', null, now() - interval '12 days', now() - interval '3 hours'),
  ('b0000000-0000-0000-0000-000000000001', null, 'คุณมาลี', '0812345003', now() - interval '90 days', now() - interval '20 days');

-- PIN staff at Siam (PIN 258046). Register a device on /t/<tenant>/b/<branch>/pos-access, then use /pos-login.
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id)
values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000006', 'cashier', 'c0000000-0000-0000-0000-000000000001');
insert into public.staff_pins (user_id, tenant_id, branch_id, pin_hash)
values ('a0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
        extensions.crypt('258046', extensions.gen_salt('bf', 8)));

-- Preset discount buttons, points (25 baht = 1 point, 1 point = 1 baht, from 10 points)
-- and one member with an opening balance (recorded in the ledger so it adds up).
insert into public.discount_presets (tenant_id, name, kind, value, sort) values
  ('b0000000-0000-0000-0000-000000000001', 'ลด 10%', 'percent', 10, 0),
  ('b0000000-0000-0000-0000-000000000001', 'ลด 50 บาท', 'amount', 50, 1),
  ('b0000000-0000-0000-0000-000000000001', 'พนักงาน 20%', 'percent', 20, 2);
insert into public.loyalty_programs (tenant_id, baht_per_point, point_value, min_redeem)
values ('b0000000-0000-0000-0000-000000000001', 25, 1, 10);
insert into public.customers (id, tenant_id, phone, display_name, points)
values ('f3000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', '0800000001', 'คุณเดโม', 120);
insert into public.points_ledger (tenant_id, customer_id, delta, kind, note)
values ('b0000000-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000001', 120, 'adjust', 'แต้มตั้งต้น (ข้อมูลเดโม)');
