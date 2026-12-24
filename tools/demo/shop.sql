-- The hosted demo's shop, on top of supabase/seed.sql. Run once, through prepare.mjs. All people and numbers are made up.

-- Menu ------------------------------------------------------------------------------------------------------------
insert into public.menu_categories (id, tenant_id, name, sort) values
  ('d0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'ยำและตำ', 2),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'กับข้าว', 3),
  ('d0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'ของทอด', 4),
  ('d0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000001', 'ของหวาน', 6);
update public.menu_categories set sort = 5 where id = 'd0000000-0000-0000-0000-000000000002';

insert into public.menu_items (id, tenant_id, category_id, name, description, price, delivery_price, station_key, sort)
select ('e0000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'b0000000-0000-0000-0000-000000000001',
       ('d0000000-0000-0000-0000-00000000000' || cat)::uuid, name, description, price, delivery, station, n
  from (values
    (1,  1, 'ข้าวกะเพราไก่ไข่ดาว', 'ไก่สับผัดใบกะเพราแห้งๆ ไข่ดาวกรอบ', 75, 90, 'hot'),
    (2,  1, 'ข้าวกะเพราเนื้อ', 'เนื้อโคขุนสับหยาบ', 95, 110, 'hot'),
    (3,  1, 'ข้าวผัดปู', 'เนื้อปูก้อน ผัดไฟแรง', 129, 149, 'hot'),
    (4,  1, 'ผัดซีอิ๊วหมู', 'เส้นใหญ่ คะน้า ไข่', 75, 89, 'hot'),
    (5,  1, 'ราดหน้าทะเล', null, 99, 115, 'hot'),
    (6,  1, 'ข้าวหมูกรอบ', 'หมูกรอบทอดใหม่ทุกวัน', 79, 95, 'hot'),
    (7,  3, 'ส้มตำไทย', null, 69, 79, 'hot'),
    (8,  3, 'ส้มตำปูปลาร้า', null, 69, 79, 'hot'),
    (9,  3, 'ลาบหมู', null, 89, 99, 'hot'),
    (10, 3, 'ยำวุ้นเส้นทะเล', null, 129, 145, 'hot'),
    (11, 3, 'ข้าวเหนียว', null, 15, 20, 'hot'),
    (12, 4, 'แกงเขียวหวานไก่', 'กะทิสด มะเขือเปราะ', 129, 145, 'hot'),
    (13, 4, 'แกงส้มชะอมกุ้ง', null, 159, 179, 'hot'),
    (14, 4, 'ผัดผักบุ้งไฟแดง', null, 79, 89, 'hot'),
    (15, 4, 'ปลากะพงทอดน้ำปลา', 'ทั้งตัว ราว 600 กรัม', 359, 389, 'hot'),
    (16, 4, 'ไข่เจียวหมูสับ', null, 89, 99, 'hot'),
    (17, 4, 'ข้าวสวย', null, 15, 20, 'hot'),
    (18, 5, 'ปีกไก่ทอดน้ำปลา', '6 ชิ้น', 109, 125, 'hot'),
    (19, 5, 'หมูแดดเดียว', null, 119, 135, 'hot'),
    (20, 5, 'ปอเปี๊ยะทอด', '5 ชิ้น', 79, 89, 'hot'),
    (21, 2, 'กาแฟเย็น', null, 55, 65, 'bar'),
    (22, 2, 'มะนาวโซดา', null, 55, 65, 'bar'),
    (23, 2, 'น้ำมะพร้าว', null, 60, 70, 'bar'),
    (24, 2, 'น้ำอัดลม', null, 25, 30, 'bar'),
    (25, 6, 'ข้าวเหนียวมะม่วง', 'มะม่วงน้ำดอกไม้', 119, 135, 'bar'),
    (26, 6, 'ไอศกรีมกะทิ', null, 59, null, 'bar'),
    (27, 6, 'บัวลอยไข่หวาน', null, 59, 69, 'bar')
  ) as v(n, cat, name, description, price, delivery, station);

-- Spice on what is spicy, toppings on one-plate dishes, sweetness on made drinks.
-- Food first and drinks after it; the box fee is not something a guest picks.
update public.menu_items set sort = 20 where id in ('e0000000-0000-0000-0000-000000000004', 'e0000000-0000-0000-0000-000000000005');
update public.menu_items set active = false where id = 'e0000000-0000-0000-0000-000000000006';

insert into public.menu_item_modifier_groups (tenant_id, menu_item_id, group_id, sort)
select 'b0000000-0000-0000-0000-000000000001', ('e0000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid,
       ('d1000000-0000-0000-0000-00000000000' || g)::uuid, g
  from (values (1, 2), (2, 2), (7, 2), (8, 2), (9, 2), (10, 2), (12, 2), (13, 2), (14, 2),
               (1, 3), (2, 3), (3, 3), (4, 3), (6, 3), (21, 1), (22, 1)) as v(i, g);

-- Siam also hands out queue numbers, asks for ratings, and takes delivery-app orders; Ari takes delivery apps only.
insert into public.pickup_displays (branch_id, tenant_id) values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');
update public.branches set settings = settings || '{"pickup":{"enabled":true},"feedback":{"enabled":true},"deliveryApps":{"lineman":30,"grab":30,"shopee":25},"watch":{"enabled":true,"cashDiff":100,"voidCount":5,"voidAmount":1000,"discountAmount":1000}}'
 where id = 'c0000000-0000-0000-0000-000000000001';
update public.branches set settings = settings || '{"feedback":{"enabled":true},"deliveryApps":{"lineman":30,"grab":30}}'
 where id = 'c0000000-0000-0000-0000-000000000002';
insert into public.reservation_settings (branch_id, tenant_id, enabled)
values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', true);

-- Stock: what the main dishes use, enough for a few days, two things running low --------------------------------------
insert into public.ingredients (id, tenant_id, name, unit, unit_cost)
select ('fa000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'b0000000-0000-0000-0000-000000000001', name, unit, cost
  from (values (1, 'ไก่สับ', 'กก.', 95), (2, 'หมูสับ', 'กก.', 145), (3, 'หมูกรอบ', 'กก.', 320), (4, 'เนื้อวัว', 'กก.', 380),
               (5, 'กุ้งสด', 'กก.', 290), (6, 'เนื้อปู', 'กก.', 850), (7, 'ปลากะพง', 'ตัว', 145), (8, 'ไข่ไก่', 'ฟอง', 4.5),
               (9, 'ข้าวสาร', 'กก.', 38), (10, 'มะละกอ', 'กก.', 28), (11, 'ใบกะเพรา', 'กก.', 90), (12, 'กะทิ', 'ลิตร', 75),
               (13, 'ชาไทย', 'กก.', 260), (14, 'มะม่วงน้ำดอกไม้', 'กก.', 85), (15, 'ปีกไก่', 'กก.', 98)) as v(n, name, unit, cost);
insert into public.recipe_lines (tenant_id, menu_item_id, ingredient_id, qty)
select 'b0000000-0000-0000-0000-000000000001', ('e0000000-0000-0000-0000-000000000' || lpad(i::text, 3, '0'))::uuid,
       ('fa000000-0000-0000-0000-0000000000' || lpad(g::text, 2, '0'))::uuid, qty
  from (values (1, 5, 0.09), (1, 8, 1), (2, 3, 0.1), (2, 9, 0.09), (2, 11, 0.02), (3, 5, 0.18), (4, 13, 0.02),
               (101, 1, 0.12), (101, 8, 1), (101, 9, 0.09), (101, 11, 0.02), (102, 4, 0.12), (102, 9, 0.09), (102, 11, 0.02),
               (103, 6, 0.06), (103, 8, 1), (103, 9, 0.1), (104, 2, 0.1), (104, 8, 1), (106, 3, 0.12), (106, 9, 0.09),
               (107, 10, 0.2), (108, 10, 0.2), (109, 2, 0.15), (112, 1, 0.15), (112, 12, 0.2), (113, 5, 0.12), (113, 8, 2),
               (115, 7, 1), (116, 8, 3), (116, 2, 0.06), (117, 9, 0.08), (118, 15, 0.4), (125, 14, 0.25), (125, 12, 0.08)) as v(i, g, qty);
insert into public.branch_stock (branch_id, ingredient_id, tenant_id, on_hand, low_at)
select b.id, g.id, g.tenant_id, round(case when g.name in ('ใบกะเพรา', 'เนื้อปู') then 0.6 when g.unit = 'ฟอง' then 180 when g.unit = 'ตัว' then 9 else 14 end * k, 1),
       case when g.unit = 'ฟอง' then 60 when g.unit = 'ตัว' then 4 else 1.5 end
  from public.ingredients g, (values ('c0000000-0000-0000-0000-000000000001'::uuid, 1.0), ('c0000000-0000-0000-0000-000000000002', 0.6)) as b(id, k)
 where g.id::text like 'fa000000-%';

-- Members: 60 made-up people, joined over the last half year. No LINE accounts: real ones join during the demo -----------
insert into public.customers (id, tenant_id, display_name, phone, first_seen_at, last_seen_at, privacy_notice_version, privacy_consented_at, marketing_consent_at)
select ('fb000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'b0000000-0000-0000-0000-000000000001',
       'คุณ' || (array['แพร','บอส','นิ่ม','อาร์ม','จอย','ตั้ม','มุก','โอ๊ต','ปลา','เจน','กอล์ฟ','ฝ้าย','ภัทร','นุ่น','บีม','ออม','ต่าย','แบงค์','อ้อม','กิ๊ฟ'])[1 + (n - 1) % 20]
         || (array[' ก.', ' ส.', ' พ.'])[1 + (n - 1) / 20],
       '08000002' || lpad(n::text, 2, '0'), t.at, t.at, 'demo', t.at, case when n % 3 > 0 then t.at end
  from generate_series(1, 60) n, lateral (select now() - make_interval(days => 181 - n * 3) as at) t;
insert into public.member_tiers (tenant_id, name, min_spend, points_multiplier, perks) values
  ('b0000000-0000-0000-0000-000000000001', 'Silver', 2000, 1.5, 'แต้มคูณ 1.5'),
  ('b0000000-0000-0000-0000-000000000001', 'Gold', 6000, 2, 'แต้มคูณ 2 และของหวานวันเกิด');

-- Promotions, rewards for points, and invite-a-friend --------------------------------------------------------------------
insert into public.promotions (id, tenant_id, name, description, audience, kind, value, min_subtotal, members_only, show_to_members) values
  ('f5000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'ลด 10% ต้อนรับ', 'ใช้ได้ทุกสาขา', 'code', 'percent', 10, 0, false, true),
  ('f5000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'ชาไทยฟรี 1 แก้ว', null, 'coupon', 'amount', 45, 0, false, false),
  ('f5000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'ส่วนลด 100 บาท', null, 'coupon', 'amount', 100, 500, false, false),
  ('f5000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'เพื่อนใหม่ลด 50', null, 'referral_friend', 'amount', 50, 200, true, false),
  ('f5000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'ขอบคุณที่ชวนเพื่อน', null, 'referral_reward', 'amount', 50, 200, true, false);
insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id)
values ('b0000000-0000-0000-0000-000000000001', true, 'f5000000-0000-0000-0000-000000000004', 'f5000000-0000-0000-0000-000000000005');
insert into public.promotion_codes (tenant_id, promotion_id, code, source)
values ('b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000001', 'WELCOME10', 'manual');
-- A new member can afford the first one after a single meal.
insert into public.rewards (tenant_id, promotion_id, points, stock) values
  ('b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000002', 5, null),
  ('b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000003', 150, 20);
insert into public.member_posts (tenant_id, kind, title, body, menu_item_id) values
  ('b0000000-0000-0000-0000-000000000001', 'menu', 'ข้าวเหนียวมะม่วงมาแล้ว', 'มะม่วงน้ำดอกไม้ มีทุกสาขา', 'e0000000-0000-0000-0000-000000000125'),
  ('b0000000-0000-0000-0000-000000000001', 'perk', 'สมาชิกจองโต๊ะเองได้', 'จองสาขาสยามล่วงหน้าได้ 30 วัน', null);
