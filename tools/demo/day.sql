-- Brings the demo shop up to this minute: eight weeks of sales until now, last night closed, tables eating, tickets in
-- the kitchen, a pickup queue and bookings for tonight. Part of .demo/seed.sql; run .demo/day.sql again on the demo's
-- morning. Running it again only fills what is missing: every id comes from the date, so nothing is counted twice, and
-- what people did while rehearsing stays. Nothing is sent to LINE.
begin;
-- Made-up history is not the shop's own doing: no edit history, no reports queued.
alter table public.bills disable trigger audit;
alter table public.payments disable trigger audit;
alter table public.customers disable trigger audit;
alter table public.day_closes disable trigger audit;
alter table public.day_closes disable trigger queue_line_reports;
alter table public.day_closes disable trigger day_closed_webhook;

-- The same text always gives the same number, 0 to 1.
create or replace function pg_temp.r(text) returns float8 language sql immutable as $$
  select (('x' || substr(md5($1), 1, 8))::bit(32)::bigint / 4294967296.0)::float8 $$;
create or replace function pg_temp.uid(text) returns uuid language sql immutable as $$ select md5('demo|' || $1)::uuid $$;

create temp table shop on commit drop as
select b.id as branch_id, b.tenant_id, b.code, (now() at time zone 'Asia/Bangkok')::date as today,
       case b.code when 'SIAM' then 34 else 19 end as base, case b.code when 'SIAM' then 0 else 0.1 end as service,
       case b.code when 'SIAM' then 'a0000000-0000-0000-0000-000000000004'::uuid else 'a0000000-0000-0000-0000-000000000002' end as cashier
  from public.branches b where b.tenant_id = 'b0000000-0000-0000-0000-000000000001' and b.code in ('SIAM', 'ARI');

-- What sells: a share of lunches and of dinners. Plates at noon, dishes to share in the evening.
create temp table dish on commit drop as
with w(no, part, lunch, dinner) as (select no, part, lunch::numeric, dinner::numeric from (values
  (1, 'food', 9, 4), (2, 'food', 14, 5), (3, 'food', 3, 8), (101, 'food', 20, 7), (102, 'food', 8, 4), (103, 'food', 7, 6),
  (104, 'food', 9, 3), (105, 'food', 4, 3), (106, 'food', 8, 3), (107, 'food', 6, 10), (108, 'food', 4, 7), (109, 'food', 3, 7),
  (110, 'food', 1, 5), (112, 'food', 2, 7), (113, 'food', 1, 4), (114, 'food', 2, 7), (115, 'food', 0.3, 5), (116, 'food', 3, 7),
  (118, 'food', 1, 7), (119, 'food', 1, 4), (120, 'food', 1, 3),
  (4, 'drink', 30, 18), (5, 'drink', 28, 30), (121, 'drink', 16, 3), (122, 'drink', 8, 12), (123, 'drink', 6, 12), (124, 'drink', 12, 25),
  (125, 'sweet', 5, 6), (126, 'sweet', 3, 3), (127, 'sweet', 2, 2)) as v(no, part, lunch, dinner))
select m.id, m.name, m.price, coalesce(m.delivery_price, m.price) as delivery, m.station_key, w.no, w.part,
       (sum(w.lunch) over p - w.lunch) / sum(w.lunch) over a as l0, sum(w.lunch) over p / sum(w.lunch) over a as l1,
       (sum(w.dinner) over p - w.dinner) / sum(w.dinner) over a as d0, sum(w.dinner) over p / sum(w.dinner) over a as d1
  from w join public.menu_items m on m.id = ('e0000000-0000-0000-0000-000000000' || lpad(w.no::text, 3, '0'))::uuid
window p as (partition by w.part order by w.no), a as (partition by w.part);

-- One row per party, up to a quarter of an hour ago. Weekends are busier and business grows slowly.
create temp table party on commit drop as
with days as (
  select s.*, d::date as day from shop s, generate_series(s.today - 56, s.today, interval '1 day') d
), parties as (
  select d.*, n, d.code || d.day || '#' || n as k from days d, lateral generate_series(1, round(
      d.base * (case extract(isodow from d.day) when 5 then 1.25 when 6 then 1.5 when 7 then 1.4 when 1 then 0.85 else 1 end)
             * (1 + 0.0025 * greatest(d.day - date '2026-10-15', 0)) * (0.88 + 0.24 * pg_temp.r(d.code || d.day)))::int) n
), timed as (
  select p.*, (array[11,11,12,12,12,12,13,13,14,15,16,17,18,18,18,19,19,19,20,20])[1 + floor(20 * pg_temp.r(k || 'h'))::int] as hour,
         pg_temp.r(k || 'c') as c from parties p
)
select pg_temp.uid(k) as id, k, tenant_id, branch_id, code, day, service, cashier, hour < 16 as lunch,
       case when c < 0.72 then 'dine_in' when c < 0.80 then 'qr' when c < 0.90 then 'takeaway' else 'delivery' end as channel,
       case when c >= 0.96 then 'grab' when c >= 0.90 then 'lineman' end as app,
       case when c < 0.80 then 1 + floor(4.2 * power(pg_temp.r(k || 'g'), case when hour < 16 then 1.6 else 0.9 end))::int else 1 + floor(2 * pg_temp.r(k || 'g'))::int end as guests,
       (day + make_interval(hours => hour, mins => case when hour = 11 then 45 + floor(15 * pg_temp.r(k || 'm')) else floor(60 * pg_temp.r(k || 'm')) end::int)) at time zone 'Asia/Bangkok' as at,
       make_interval(mins => case when c < 0.80 then 32 + floor(34 * pg_temp.r(k || 'l'))::int else 22 end) as stay,
       -- Fifteen regulars, twenty who come now and then, and the rest seen once or twice.
       case when c < 0.90 and pg_temp.r(k || 'v') < 0.14
            then ('fb000000-0000-0000-0000-0000000000' || lpad((case when pg_temp.r(k || 'u') < 0.62 then 1 + floor(15 * pg_temp.r(k || 'w'))
              when pg_temp.r(k || 'u') < 0.91 then 16 + floor(20 * pg_temp.r(k || 'w')) else 36 + floor(25 * pg_temp.r(k || 'w')) end)::text, 2, '0'))::uuid end as member
  from timed;
delete from party p where p.at > now() - interval '15 minutes'
   or exists (select 1 from public.bills b where b.id = p.id)
   -- A day somebody closed stays as it was counted.
   or exists (select 1 from public.day_closes c where c.branch_id = p.branch_id and c.business_date = p.day);
update party p set member = null from public.customers c where c.id = p.member and c.first_seen_at > p.at; -- not a member yet

-- What each party has: a dish each and one to share at dinner, drinks for most, dessert for some.
create temp table line on commit drop as
with picks as (
  select p.*, 'food' as part, k || 'f' || i as pk from party p, lateral generate_series(1, p.guests + case when p.lunch then 0 else 1 end) i
  union all select p.*, 'drink', k || 'd' || i from party p, lateral generate_series(1, p.guests) i where p.app is null and pg_temp.r(k || 'dd' || i) < 0.75
  union all select p.*, 'sweet', k || 's' from party p where pg_temp.r(k || 'ss') < 0.16
), chosen as (
  select x.*, d.no, d.id as dish_id from picks x join dish d on d.part = x.part
     and pg_temp.r(x.pk) >= case when x.lunch then d.l0 else d.d0 end and pg_temp.r(x.pk) < case when x.lunch then d.l1 else d.d1 end
), sides as (
  -- Papaya salad and larb go with sticky rice; curries and fried dishes with steamed rice.
  select distinct on (k, side) c.*, side from chosen c, lateral (select case when c.no in (107, 108, 109) then 111 when c.no between 112 and 116 then 117 end as side) s
   where side is not null and pg_temp.r(c.k || side) < 0.55 order by k, side, pk
), every as (
  select k, id, branch_id, tenant_id, channel, app, at, dish_id, 1 as qty, pk from chosen
  union all
  select k, id, branch_id, tenant_id, channel, app, at, ('e0000000-0000-0000-0000-000000000' || side)::uuid, greatest(1, least(guests, 2)), k || side from sides
), dressed as (
  select e.*, coalesce((select jsonb_agg(jsonb_build_object('groupId', g.id, 'group', g.name, 'optionId', o.id, 'name', o.name, 'price', o.price_delta) order by x.sort)
      from public.menu_item_modifier_groups x join public.modifier_groups g on g.id = x.group_id
      join lateral (select o.*, row_number() over (order by o.sort) as n from public.modifier_options o where o.group_id = g.id) o
        on o.n = case when g.min_select = 0 then case when pg_temp.r(e.pk || g.id) < 0.22 then 1 when pg_temp.r(e.pk || g.id) < 0.3 then 3 end
                      else (array[1, 1, 2, 2, 2, 3])[1 + floor(6 * pg_temp.r(e.pk || g.id))::int] end
     where x.menu_item_id = e.dish_id), '[]') as modifiers
    from every e
)
select k, d.id as party_id, d.branch_id, d.tenant_id, at, dish_id, modifiers, sum(qty)::int as qty, pg_temp.uid(k || dish_id || modifiers) as id,
       m.name || coalesce((select string_agg(' · ' || (j ->> 'name'), '' order by n) from jsonb_array_elements(modifiers) with ordinality as t(j, n)), '') as name,
       case when channel = 'delivery' then coalesce(m.delivery_price, m.price) else coalesce(o.price, m.price) end
         + coalesce((select sum((j ->> 'price')::numeric) from jsonb_array_elements(modifiers) j), 0) as price, m.station_key
  from dressed d join public.menu_items m on m.id = d.dish_id
  left join public.menu_item_branch_overrides o on o.menu_item_id = m.id and o.branch_id = d.branch_id
 group by k, d.id, d.branch_id, d.tenant_id, at, dish_id, modifiers, channel, m.name, m.price, m.delivery_price, m.station_key, o.price;

create temp table bill on commit drop as
with sums as (select party_id, sum(qty * price) as subtotal from line group by 1), cut as (
  select p.*, s.subtotal, pg_temp.r(k || 'x') as x from party p join sums s on s.party_id = p.id
), less as (
  select c.*, case when app is null and x < 0.09 then round(subtotal * 0.1, 2) else 0 end as discount from cut c
)
select l.*, x < 0.05 and discount > 0 as by_code, case when app is null and channel <> 'takeaway' then round((subtotal - discount) * service, 2) else 0 end as fee,
       subtotal - discount + case when app is null and channel <> 'takeaway' then round((subtotal - discount) * service, 2) else 0 end as total
  from less l;

insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, status, opened_by, opened_at, closed_at)
select id, tenant_id, branch_id, case when app = 'grab' then 'GrabFood GF-' || right(id::text, 4) when app = 'lineman' then 'LINE MAN LM-' || right(id::text, 4)
         when channel = 'takeaway' then 'กลับบ้าน #' || upper(right(id::text, 4)) else 'T' || 1 + floor(8 * pg_temp.r(k || 't'))::int end,
       guests, 'closed', cashier, at - stay, at from bill;
insert into public.orders (id, tenant_id, branch_id, session_id, channel, pay_timing, status, placed_by, delivery_app, delivery_ref, device_id, client_created_at, created_at)
select id, tenant_id, branch_id, id, channel::public.order_channel, 'after', 'completed', case when channel <> 'qr' then cashier end, app,
       case app when 'grab' then 'GF-' || right(id::text, 4) when 'lineman' then 'LM-' || right(id::text, 4) end, 'demo', at - stay + interval '4 minutes', at - stay + interval '4 minutes' from bill;
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, station_key, modifiers, status, status_at, created_at)
select l.id, l.tenant_id, l.branch_id, party_id, dish_id, name, qty, price, station_key, modifiers, 'served',
       l.at - b.stay + make_interval(mins => 9 + floor(9 * pg_temp.r(l.id::text))::int), l.at - b.stay + interval '4 minutes' from line l join bill b on b.id = l.party_id;
insert into public.bills (id, tenant_id, branch_id, session_id, status, subtotal, discount, service_charge, vat, total, vat_mode, vat_rate, discount_reason,
                          promotion_id, promotion_code_id, promotion_discount, customer_id, points_earned, opened_by, opened_at, closed_by, closed_at)
select b.id, b.tenant_id, b.branch_id, b.id, 'paid', subtotal, discount, fee, round(total * 7 / 107, 2), total, 'inclusive', 0.07,
       case when discount > 0 and not by_code then 'ลูกค้าประจำ' end, case when by_code then c.promotion_id end, case when by_code then c.id end,
       case when by_code then discount else 0 end, member, case when member is not null then floor(total / 25)::int else 0 end, cashier, at - interval '5 minutes', cashier, at
  from bill b left join public.promotion_codes c on c.tenant_id = b.tenant_id and c.code = 'WELCOME10';
insert into public.bill_lines (id, tenant_id, bill_id, order_item_id, description, qty, unit_price, amount, kind)
select pg_temp.uid('line' || id), tenant_id, party_id, id, name, qty, price, qty * price, 'item' from line;
insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, received_by, confirmed_by, confirmed_at, created_at)
select pg_temp.uid('pay' || k), tenant_id, branch_id, id,
       case when app is not null then 'other' else (array['promptpay','promptpay','promptpay','promptpay','cash','cash','cash','card','transfer','promptpay'])[1 + floor(10 * pg_temp.r(k || 'p'))::int] end::public.payment_method,
       total, 'confirmed', cashier, cashier, at, at from bill;
insert into public.promotion_redemptions (id, tenant_id, branch_id, promotion_id, code_id, bill_id, customer_id, amount, bill_total, created_at)
select pg_temp.uid('promo' || k), b.tenant_id, b.branch_id, c.promotion_id, c.id, b.id, member, discount, total, at
  from bill b join public.promotion_codes c on c.tenant_id = b.tenant_id and c.code = 'WELCOME10' where by_code;
update public.promotion_codes c set uses = (select count(*) from public.promotion_redemptions r where r.code_id = c.id) where c.code = 'WELCOME10' and c.tenant_id = 'b0000000-0000-0000-0000-000000000001';

-- Points and last visits of the made-up members.
insert into public.points_ledger (id, tenant_id, customer_id, bill_id, delta, kind, created_at)
select pg_temp.uid('points' || k), tenant_id, member, id, floor(total / 25)::int, 'earn', at from bill where member is not null and total >= 25;
update public.customers c set points = s.points, last_seen_at = greatest(c.last_seen_at, s.at)
  from (select customer_id, sum(delta) as points, max(created_at) as at from public.points_ledger group by 1) s
 where s.customer_id = c.id and c.id::text like 'fb000000-%';

-- One table in five leaves a rating.
insert into public.bill_feedback (bill_id, tenant_id, branch_id, score, comment, answered_at, created_at)
select id, tenant_id, branch_id, score, case when pg_temp.r(k || 'o') < 0.45 then
         case when score >= 4 then (array['อร่อยมาก จะมาอีก','พนักงานน่ารัก บริการดี','กะเพราหอมมาก','อาหารออกไว','ปลากะพงทอดกรอบดีมาก','สั่งผ่าน QR สะดวกดี'])[1 + floor(6 * pg_temp.r(k || 'q'))::int]
              when score = 3 then (array['รสชาติดี แต่รอนานไปหน่อย','ร้านแน่น เสียงดัง','ต้มยำเค็มไปนิด'])[1 + floor(3 * pg_temp.r(k || 'q'))::int]
              else (array['รออาหารเกือบ 40 นาที','ได้เมนูผิด'])[1 + floor(2 * pg_temp.r(k || 'q'))::int] end end, at + interval '10 minutes', at
  from (select b.*, case when pg_temp.r(k || 'n') < 0.55 then 5 when pg_temp.r(k || 'n') < 0.83 then 4 when pg_temp.r(k || 'n') < 0.94 then 3 else 2 end as score
          from bill b where channel in ('dine_in', 'qr') and pg_temp.r(k || 'fb') < 0.2) b;

-- Every day before today is closed, with the drawer counted.
insert into public.day_closes (id, tenant_id, branch_id, business_date, period_start, period_end, totals_by_method, payments_total, bills_count, discounts_total,
                               voids_count, voids_total, cash_expected, cash_counted, cash_difference, closed_by, closed_at)
select pg_temp.uid('close' || s.code || d), s.tenant_id, s.branch_id, d::date, (t ->> 'periodStart')::timestamptz, (t ->> 'periodEnd')::timestamptz, t -> 'byMethod',
       (t ->> 'paymentsTotal')::numeric, (t ->> 'billsCount')::int, (t ->> 'discountsTotal')::numeric, (t ->> 'voidsCount')::int, (t ->> 'voidsTotal')::numeric,
       2000 + (t #>> '{byMethod,cash}')::numeric, 2000 + (t #>> '{byMethod,cash}')::numeric + off, off,
       case s.code when 'SIAM' then 'a0000000-0000-0000-0000-000000000003'::uuid else s.cashier end, (d::date + time '22:10') at time zone 'Asia/Bangkok'
  from shop s, lateral generate_series(s.today - 56, s.today - 1, interval '1 day') d, lateral app.day_totals(s.branch_id, d::date) t,
       lateral (select case when pg_temp.r(s.code || d || 'off') < 0.8 then 0 else (array[-20, -5, 10, -40])[1 + floor(4 * pg_temp.r(s.code || d || 'by'))::int] end as off) o
on conflict (branch_id, business_date) do nothing;
insert into public.cash_drawer_sessions (tenant_id, branch_id, opening_float, opened_by, opened_at)
select tenant_id, branch_id, 2000, cashier, least(now(), (today + time '10:00') at time zone 'Asia/Bangkok') from shop s
 where not exists (select 1 from public.cash_drawer_sessions c where c.branch_id = s.branch_id and c.closed_at is null)
   and not exists (select 1 from public.day_closes c where c.branch_id = s.branch_id and c.business_date = s.today);

-- Right now at Siam ------------------------------------------------------------------------------------------------------
-- Earlier "right now" tables that nobody billed make way for new ones. T3 and T6 stay free for the demo itself.
create temp table stale on commit drop as
select o.id from public.orders o where o.device_id = 'demo-live' and o.branch_id = 'c0000000-0000-0000-0000-000000000001'
   and not exists (select 1 from public.bills b where b.session_id = o.session_id);
delete from public.orders where id in (select id from stale);
delete from public.table_sessions s where s.id in (select id from stale) and not exists (select 1 from public.orders o where o.session_id = s.id);

create temp table live (id uuid, label text, guests int, mins int, channel text, dishes int[], states text[]) on commit drop;
insert into live select gen_random_uuid(), v.* from (values
  ('T1', 2, 6,  'dine_in', array[101, 104, 4], array['preparing', 'sent', 'ready']),
  ('T2', 4, 24, 'dine_in', array[115, 114, 112, 117], array['preparing', 'served', 'served', 'served']),
  ('T4', 3, 11, 'qr',      array[107, 109, 111, 124], array['preparing', 'ready', 'ready', 'served']),
  ('T5', 2, 48, 'dine_in', array[1, 3, 5], array['served', 'served', 'served']),
  ('T7', 4, 2,  'qr',      array[118, 110, 116, 123], array['sent', 'sent', 'sent', 'sent']),
  ('Q1', 1, 9,  'takeaway', array[102, 121], array['ready', 'ready']),
  ('Q2', 1, 4,  'takeaway', array[2, 4], array['preparing', 'ready']),
  ('Q3', 1, 1,  'takeaway', array[106], array['sent'])) as v;
-- A table somebody is using already is left alone.
delete from live l using public.dining_tables t where t.branch_id = 'c0000000-0000-0000-0000-000000000001' and t.label = l.label
   and exists (select 1 from public.table_session_tables x join public.table_sessions s on s.id = x.session_id where x.table_id = t.id and s.status <> 'closed');
insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, status, opened_by, opened_at)
select l.id, s.tenant_id, s.branch_id, case when channel = 'takeaway' then 'กลับบ้าน #' || upper(right(l.id::text, 4)) else label end, guests, 'open', s.cashier,
       now() - make_interval(mins => mins + 4) from live l, shop s where s.code = 'SIAM';
insert into public.table_session_tables (tenant_id, session_id, table_id)
select t.tenant_id, l.id, t.id from live l join public.dining_tables t on t.label = l.label and t.branch_id = 'c0000000-0000-0000-0000-000000000001';
insert into public.orders (id, tenant_id, branch_id, session_id, channel, pay_timing, status, placed_by, device_id, client_created_at, created_at)
select l.id, s.tenant_id, s.branch_id, l.id, channel::public.order_channel, 'after', 'open', case when channel <> 'qr' then s.cashier end, 'demo-live',
       now() - make_interval(mins => mins), now() - make_interval(mins => mins) from live l, shop s where s.code = 'SIAM';
insert into public.order_items (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price, station_key, modifiers, status, status_at, created_at)
select gen_random_uuid(), s.tenant_id, s.branch_id, l.id, d.id, d.name || case when o.id is null then '' else ' · ' || o.name end, 1, d.price, d.station_key,
       case when o.id is null then '[]' else jsonb_build_array(jsonb_build_object('groupId', o.group_id, 'group', o.group_name, 'optionId', o.id, 'name', o.name, 'price', o.price_delta)) end,
       states[i]::public.order_item_status, now() - make_interval(mins => mins / 2), now() - make_interval(mins => mins)
  from shop s, live l, lateral unnest(l.dishes) with ordinality as u(no, i)
  join lateral (select m.id, m.name, m.price, m.station_key from public.menu_items m where m.id = ('e0000000-0000-0000-0000-000000000' || lpad(no::text, 3, '0'))::uuid) d on true
  left join lateral (select o.*, g.name as group_name from public.menu_item_modifier_groups x join public.modifier_groups g on g.id = x.group_id and g.min_select = 1
                       join public.modifier_options o on o.group_id = g.id where x.menu_item_id = d.id order by o.sort offset 1 limit 1) o on true
 where s.code = 'SIAM';
with numbered as (
  select l.id, l.label, l.mins, s.today, s.tenant_id, s.branch_id, row_number() over (order by l.label)
         + coalesce((select max(number) from public.pickup_tickets t where t.branch_id = s.branch_id and t.day = s.today), 22) as number
    from live l, shop s where l.channel = 'takeaway' and s.code = 'SIAM'
), given as (
  insert into public.pickup_tickets (order_id, tenant_id, branch_id, day, number, state, calls, called_at, created_at)
  select id, tenant_id, branch_id, today, number, case label when 'Q1' then 'called' else 'preparing' end, case label when 'Q1' then 1 else 0 end,
         case label when 'Q1' then now() - interval '2 minutes' end, now() - make_interval(mins => mins) from numbered
  returning order_id, number)
update public.table_sessions s set label = 'คิว ' || app.queue_text(g.number) || ' · ' || s.label from given g where s.id = g.order_id;

-- Bookings: tonight and tomorrow, the ones still ahead.
create temp table booking on commit drop as
select pg_temp.uid('book' || s.today + v.day || v.at) as id, s.tenant_id, s.branch_id, v.party, v.name, v.phone, v.label, v.note, (s.today + v.day + v.at::time) at time zone 'Asia/Bangkok' as starts
  from shop s, (values (0, '18:00', 4, 'คุณแพร ก.', '0800000201', 'T8', 'ขอโต๊ะริมระเบียง'), (0, '18:30', 2, 'คุณเจน ก.', '0800000210', 'T9', null),
                       (0, '19:30', 6, 'คุณภัทร ก.', '0800000213', 'T10', 'วันเกิด มีเค้กมาเอง'), (1, '12:00', 3, 'คุณนุ่น ก.', '0800000214', 'T8', null),
                       (1, '18:30', 4, 'คุณบอส ก.', '0800000202', 'T9', null)) as v(day, at, party, name, phone, label, note) where s.code = 'SIAM';
delete from booking b using public.dining_tables t where t.branch_id = b.branch_id and t.label = b.label and (b.starts < now() + interval '15 minutes'
    or exists (select 1 from public.reservations r where r.id = b.id)
    or exists (select 1 from public.reservation_tables r where r.table_id = t.id and r.held and r.during && tstzrange(b.starts, b.starts + interval '90 minutes')));
insert into public.reservations (id, tenant_id, branch_id, party, starts_at, ends_at, source, name, phone, note, privacy_notice_version)
select id, tenant_id, branch_id, party, starts, starts + interval '90 minutes', 'online', name, phone, note, 'demo' from booking;
insert into public.reservation_tables (tenant_id, reservation_id, table_id, during)
select b.tenant_id, b.id, t.id, tstzrange(b.starts, b.starts + interval '90 minutes') from booking b join public.dining_tables t on t.branch_id = b.branch_id and t.label = b.label;

alter table public.bills enable trigger audit;
alter table public.payments enable trigger audit;
alter table public.customers enable trigger audit;
alter table public.day_closes enable trigger audit;
alter table public.day_closes enable trigger queue_line_reports;
alter table public.day_closes enable trigger day_closed_webhook;
commit;

-- What is there now.
select (select count(*) from public.bills b where b.tenant_id = 'b0000000-0000-0000-0000-000000000001' and b.status = 'paid') as paid_bills,
       (select count(*) from public.bills b where b.branch_id = 'c0000000-0000-0000-0000-000000000001' and b.status = 'paid'
           and (b.closed_at at time zone 'Asia/Bangkok')::date = (now() at time zone 'Asia/Bangkok')::date) as siam_today,
       (select count(*) from public.table_sessions s where s.branch_id = 'c0000000-0000-0000-0000-000000000001' and s.status = 'open') as open_now,
       (select max(business_date) from public.day_closes) as last_closed;
