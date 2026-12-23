-- Local development seed, part 2: customer accounts for testing (docs/test-accounts.md).
-- Never run against production. Safe to run again: it adds what is missing and moves the
-- demo booking to the day after tomorrow.
--
-- Customers have no password. They "sign in" through the LINE stand-in (pnpm line:mock),
-- which knows the same LINE ids. The fourth demo customer has no row here: they have never joined.

-- LINE for the demo shop. None of these values exist at LINE.
update public.tenants set line_login_channel_id = '1000000001'
 where id = 'b0000000-0000-0000-0000-000000000001' and line_login_channel_id is null;
insert into public.line_settings (tenant_id, liff_id) values ('b0000000-0000-0000-0000-000000000001', '1000000001-DemoShop')
on conflict (tenant_id) do nothing;
update public.line_settings
   set message_secret_id = vault.create_secret('demo-line-token-not-real-' || repeat('0', 40), 'demo-line-token'), token_set_at = now()
 where tenant_id = 'b0000000-0000-0000-0000-000000000001' and liff_id = '1000000001-DemoShop' and message_secret_id is null;

insert into public.customers (id, tenant_id, line_user_id, display_name, phone, points, referral_code,
                              privacy_notice_version, privacy_consented_at, marketing_consent_at, first_seen_at) values
  ('f4000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'U' || md5('demo-member-1'), 'คุณฟ้า (เดโม)', '0800000011', 88, 'REFDEMO11',
   'demo', now() - interval '60 days', now() - interval '60 days', now() - interval '60 days'),
  ('f4000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'U' || md5('demo-member-2'), 'คุณเมฆ (เดโม)', '0800000012', 10, 'REFDEMO12',
   'demo', now() - interval '6 days', null, now() - interval '6 days'),
  ('f4000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'U' || md5('demo-member-3'), 'คุณฝน (เดโม)', null, 0, null,
   'demo', now(), null, now())
on conflict (id) do nothing;

insert into public.promotions (id, tenant_id, name, description, audience, kind, value, min_subtotal, members_only, show_to_members, per_customer_limit) values
  ('f5000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'ฉลองเปิดร้าน', 'ใช้ได้ทุกสาขา', 'code', 'percent', 10, 0, false, true, null),
  ('f5000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'ชาไทยฟรี 1 แก้ว', null, 'coupon', 'amount', 45, 0, false, false, null),
  ('f5000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'ส่วนลด 100 บาท', null, 'coupon', 'amount', 100, 500, false, false, null),
  ('f5000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'เพื่อนใหม่ลด 50', null, 'referral_friend', 'amount', 50, 200, true, false, null),
  ('f5000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'ขอบคุณที่ชวนเพื่อน', null, 'referral_reward', 'amount', 50, 200, true, false, null)
on conflict (id) do nothing;
insert into public.referral_programs (tenant_id, enabled, friend_promotion_id, reward_promotion_id)
values ('b0000000-0000-0000-0000-000000000001', true, 'f5000000-0000-0000-0000-000000000004', 'f5000000-0000-0000-0000-000000000005')
on conflict (tenant_id) do nothing;
insert into public.promotion_codes (id, tenant_id, promotion_id, code, customer_id, max_uses, uses, source) values
  ('f6000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000001', 'OPEN10', null, null, 1, 'manual'),
  -- Unused: swapped for points, and the thank-you for inviting a friend.
  ('f6000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000002', 'CDEMOTEA', 'f4000000-0000-0000-0000-000000000001', 1, 0, 'reward'),
  ('f6000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000005', 'RWDEMO11', 'f4000000-0000-0000-0000-000000000001', 1, 0, 'referral'),
  -- Nobody's yet: type it in the wallet to claim it.
  ('f6000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000003', 'CDEMO100', null, 1, 0, 'batch')
on conflict (id) do nothing;
insert into public.rewards (tenant_id, promotion_id, points, stock) values
  ('b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000002', 50, null),
  ('b0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000003', 150, 20)
on conflict (promotion_id) do nothing;
insert into public.member_posts (id, tenant_id, kind, title, body, menu_item_id) values
  ('f7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'menu', 'เมนูแนะนำเดือนนี้', 'ลองได้แล้วที่ทุกสาขา', 'e0000000-0000-0000-0000-000000000001'),
  ('f7000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'perk', 'สมาชิกจองโต๊ะเองได้', 'จองสาขาสยามล่วงหน้าได้ 30 วัน', null)
on conflict (id) do nothing;

-- Two paid bills: ฟ้า used OPEN10; เมฆ's first one used ฟ้า's invitation.
insert into public.bills (id, tenant_id, branch_id, status, subtotal, discount, vat, total, customer_id, points_earned,
                          promotion_id, promotion_code_id, promotion_discount, referrer_id, opened_at, closed_at) values
  ('f8000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'paid', 500, 50, 29.44, 450,
   'f4000000-0000-0000-0000-000000000001', 18, 'f5000000-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000001', 50, null,
   now() - interval '20 days 1 hour', now() - interval '20 days'),
  ('f8000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'paid', 300, 50, 16.36, 250,
   'f4000000-0000-0000-0000-000000000002', 10, 'f5000000-0000-0000-0000-000000000004', null, 50, 'f4000000-0000-0000-0000-000000000001',
   now() - interval '5 days 1 hour', now() - interval '5 days')
on conflict (id) do nothing;
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, confirmed_at, created_at) values
  ('f8100000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-000000000001', 'cash', 450, 'confirmed', now() - interval '20 days', now() - interval '20 days'),
  ('f8100000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-000000000002', 'cash', 250, 'confirmed', now() - interval '5 days', now() - interval '5 days')
on conflict (id) do nothing;
insert into public.promotion_redemptions (id, tenant_id, branch_id, promotion_id, code_id, bill_id, customer_id, amount, bill_total, created_at) values
  ('f8200000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000001',
   'f6000000-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 50, 450, now() - interval '20 days'),
  ('f8200000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000004',
   null, 'f8000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', 50, 250, now() - interval '5 days')
on conflict (id) do nothing;
insert into public.referrals (id, tenant_id, referrer_id, referee_id, bill_id, status, reward_code_id, created_at)
values ('f8300000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001',
        'f4000000-0000-0000-0000-000000000002', 'f8000000-0000-0000-0000-000000000002', 'rewarded', 'f6000000-0000-0000-0000-000000000003', now() - interval '5 days')
on conflict (id) do nothing;
insert into public.reward_redemptions (id, tenant_id, customer_id, promotion_id, code_id, points, created_at)
values ('f8400000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001',
        'f5000000-0000-0000-0000-000000000002', 'f6000000-0000-0000-0000-000000000002', 50, now() - interval '3 days')
on conflict (id) do nothing;
insert into public.points_ledger (id, tenant_id, customer_id, bill_id, delta, kind, note, created_at) values
  ('f8500000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', null, 120, 'adjust', 'แต้มตั้งต้น (ข้อมูลเดโม)', now() - interval '60 days'),
  ('f8500000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-000000000001', 18, 'earn', null, now() - interval '20 days'),
  ('f8500000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', null, -50, 'redeem', 'แลก ชาไทยฟรี 1 แก้ว', now() - interval '3 days'),
  ('f8500000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000002', 'f8000000-0000-0000-0000-000000000002', 10, 'earn', null, now() - interval '5 days')
on conflict (id) do nothing;

-- Siam takes bookings; ฟ้า has one the day after tomorrow at 18:30.
insert into public.reservation_settings (branch_id, tenant_id, enabled)
values ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', true) on conflict (branch_id) do nothing;
with slot as (
  select ((now() at time zone 'Asia/Bangkok')::date + 2 + time '18:30') at time zone 'Asia/Bangkok' as at)
insert into public.reservations (id, tenant_id, branch_id, customer_id, party, starts_at, ends_at, source, name, phone, privacy_notice_version)
select 'f9000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
       'f4000000-0000-0000-0000-000000000001', 4, at, at + interval '90 minutes', 'online', 'คุณฟ้า (เดโม)', '0800000011', 'demo' from slot
on conflict (id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at, status = 'booked';
insert into public.reservation_links (reservation_id) values ('f9000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.reservation_tables (tenant_id, reservation_id, table_id, during)
select r.tenant_id, r.id, t.id, tstzrange(r.starts_at, r.ends_at)
  from public.reservations r join public.dining_tables t on t.branch_id = r.branch_id and t.label = 'T6'
 where r.id = 'f9000000-0000-0000-0000-000000000001'
   and not exists (select 1 from public.reservation_tables x where x.reservation_id = r.id);
