# โมดูล Events & Venue: ข้อเสนอโครงสร้างฐานข้อมูล

สถานะ: **ร่างเพื่อตัดสินใจ ยังไม่มี migration หรือโค้ด** (23 ธ.ค. 2026)

เอกสารนี้แปลงสเปกโมดูล Events & Venue เป็นตาราง และบอกว่าต่อกับการจองและบิลที่มีอยู่ตรงไหน
ส่วนที่รอนักบัญชีมีเครื่องหมาย **[รอ Q1]** เป็นต้น เลขข้อตรงกับลำดับคำถามในสเปก และสรุปไว้ในหัวข้อ 9

## 1. ข้อสรุป

1. **เงินรับล่วงหน้าทุกแบบใช้บัญชีเดียว** คือ `prepayments` (ยอด) กับ `prepayment_entries` (รายการเดินบัญชี เพิ่มได้อย่างเดียว)
2. **หักมัดจำเข้าบิลเป็นการชำระเงิน ไม่ใช่ส่วนลด** ถ้าเป็นส่วนลด ฐาน VAT ค่าบริการ และยอดขายจะผิด
3. **เงินรับล่วงหน้าไม่ใช่ยอดขายในวันที่รับ** เงินสดเข้าลิ้นชักวันนั้น แต่ยอดขายเกิดเมื่อหักเข้าบิล
4. **เหมาร้านกันโต๊ะด้วยตัวกันซ้อนเดิม** (`reservation_tables`) การจองโต๊ะกับการเหมาจึงชนกันไม่ได้ที่ระดับฐานข้อมูล
5. **ค่าเข้า ค่าเช่า ส่วนต่างขั้นต่ำ และค่าใช้จ่ายเพิ่ม เป็นบรรทัดในบิลเดิม** จึงได้ใบเสร็จ VAT รายงาน และประวัติแก้ไขจากของเดิม
6. จุดที่แก้ของเดิมหนักที่สุดคือ **การคิดยอดบิล** เพราะบางบรรทัดอาจไม่คิดค่าบริการหรือ VAT (หัวข้อ 5.2)

## 2. ขอบเขต

| เฟส | รวม | ในเอกสารนี้ |
|---|---|---|
| MVP | มัดจำ ค่าเข้า เหมาร้านหรือโซน ใบเสนอราคา ยอดขั้นต่ำ ค่าใช้จ่ายเพิ่ม ปฏิทินกันทับ | ออกแบบครบ |
| 2 | งาน (events) บัตร เช็กอิน รายชื่อแขก โน้ตครัว กำไรต่องาน | บอกจุดต่อเท่านั้น (หัวข้อ 8) |
| 3 | เช็กอินออฟไลน์ ส่งต่อบัตร ส่วนแบ่งศิลปิน | บอกจุดต่อเท่านั้น |

## 3. ERD ของ MVP

ตารางที่มีอยู่แล้ว: `reservations`, `reservation_tables`, `dining_tables`, `table_sessions`, `bills`, `bill_lines`, `payments`, `cash_movements`, `customers`

```mermaid
erDiagram
  tenants ||--o{ tenant_modules : "opens"
  branches ||--o{ deposit_policies : "has"
  branches ||--o{ venue_zones : "has"
  branches ||--o{ venue_packages : "offers"
  branches ||--o{ cover_rules : "has"
  branches ||--o{ charge_items : "has"

  venue_zones ||--o{ venue_zone_tables : "contains"
  dining_tables ||--o{ venue_zone_tables : "in"

  venue_packages |o--o{ venue_bookings : "used by"
  venue_bookings ||--o{ venue_booking_zones : "holds zones"
  venue_zones ||--o{ venue_booking_zones : "held by"
  venue_bookings ||--o{ quotations : "versions"
  quotations ||--|{ quotation_lines : "lists"
  charge_items |o--o{ quotation_lines : "from"

  reservations |o--o{ reservation_tables : "holds tables"
  venue_bookings |o--o{ reservation_tables : "holds tables"
  dining_tables ||--o{ reservation_tables : "held in"

  reservations |o--o{ payment_requests : "asks deposit"
  venue_bookings |o--o{ payment_requests : "asks deposit or balance"
  payment_requests |o--o{ prepayments : "paid by"
  reservations |o--o{ prepayments : "source"
  venue_bookings |o--o{ prepayments : "source"
  cover_entries |o--o| prepayments : "food credit"
  prepayments ||--|{ prepayment_entries : "ledger"
  prepayments ||--o{ prepayment_refunds : "refund"
  prepayment_refunds |o--o| prepayment_entries : "written when done"
  prepayment_entries |o--o| payments : "applied to bill"
  prepayment_entries |o--o| cash_movements : "cash in or out"

  venue_bookings |o--o| table_sessions : "event session"
  reservations |o--o| table_sessions : "seated as"
  table_sessions ||--o{ bills : "billed as"
  cover_rules ||--o{ cover_entries : "priced by"
  cover_entries }o--|| bills : "charged on"
  bills ||--o{ bill_lines : "has"
  bills ||--o{ payments : "paid by"
  charge_items |o--o{ bill_lines : "from"
```

## 4. ตารางใหม่

ทุกตารางมี `id uuid`, `tenant_id`, `created_at` และตารางระดับสาขามี `branch_id` พร้อม FK คู่ `(branch_id, tenant_id)`
เงินเป็น `numeric(12,2)` บาท ทุกตารางเปิด RLS และเขียนผ่านฟังก์ชัน `SECURITY DEFINER` เท่านั้น

### 4.1 เปิดปิดโมดูล

**`tenant_modules`** PK `(tenant_id, module_key)`

| คอลัมน์ | หมายเหตุ |
|---|---|
| `module_key` | `events` |
| `enabled` | ค่าเริ่มต้น false |
| `features text[]` | `deposit`, `cover`, `venue`, `min_spend`, `charges` (ภายหลัง `ticket`, `rev_share`) |
| `updated_by`, `updated_at` | |

- สิทธิ์ใช้ของแพ็กเกจเก็บใน `plans.features` ซึ่งมีคอลัมน์อยู่แล้วแต่ยังว่าง
- ทุกฟังก์ชันที่ **สร้าง** รายการใหม่เรียก `app.module_on(tenant, 'events', feature)` ส่วนการอ่าน หักมัดจำ และคืนเงินทำได้เสมอ เงินลูกค้าจึงไม่ค้างเพราะแพ็กเกจหมดอายุ
- ปิดโมดูลไม่ได้ถ้ายังมี `prepayments.balance > 0` หรือการเหมาในอนาคตที่ยืนยันแล้ว
- พาร์ตเนอร์เปิดแทนได้เฉพาะเมื่อมีสิทธิ์ที่เจ้าของให้อยู่ (`support_grants`) เหมือนการตั้งค่าอื่น

### 4.2 เงินรับล่วงหน้า

**`deposit_policies`** นโยบายต่อสาขาต่อการใช้งาน

| คอลัมน์ | หมายเหตุ |
|---|---|
| `applies_to` | `table_booking`, `venue_booking` (ภายหลัง `event`) |
| `min_party` | จองกี่คนขึ้นไปจึงต้องมัดจำ |
| `method`, `value` | `per_head`, `fixed`, `percent` |
| `hold_minutes` | จ่ายไม่ทันแล้วปล่อยโต๊ะ |
| `refund_tiers jsonb` | `[{"hoursBefore":72,"percent":100}]` ตรวจรูปแบบในฟังก์ชัน |
| `leftover` | บิลน้อยกว่ามัดจำ: `refund` หรือ `credit` |

นโยบายถูก **คัดลอกลง `payment_requests.terms`** ตอนส่งให้ลูกค้า แก้นโยบายทีหลังไม่กระทบคนที่จองแล้ว

**`payment_requests`** สิ่งที่ขอให้ลูกค้าจ่าย ใช้แทนตาราง `invoices` ในสเปก และครอบคลุมมัดจำจองโต๊ะด้วย

| คอลัมน์ | หมายเหตุ |
|---|---|
| `reservation_id`, `venue_booking_id` | มีค่าได้อย่างเดียว: `check (num_nonnulls(...) = 1)` |
| `kind` | `deposit`, `balance` |
| `number` | เลขใบแจ้งหนี้ ไม่ใช่เลขใบกำกับภาษี |
| `amount`, `due_at`, `terms jsonb` | |
| `status` | `open`, `paid`, `expired`, `cancelled` |
| `token_hash` | ลิงก์จ่ายของลูกค้า เก็บเฉพาะ hash |

**`prepayments`** เงินหนึ่งก้อนที่รับแล้ว

| คอลัมน์ | หมายเหตุ |
|---|---|
| `reservation_id`, `venue_booking_id`, `cover_entry_id` | แหล่งที่มา มีค่าได้อย่างเดียว (เฟส 2 เพิ่ม `ticket_order_id`) |
| `payment_request_id`, `customer_id` | ว่างได้ |
| `method`, `reference` | `cash`, `promptpay`, `card`, `transfer` |
| `amount` | ยอดที่รับ แก้ไม่ได้ |
| `status` | `pending` (รอยืนยันเงินโอน), `confirmed`, `rejected` |
| `balance` | ยอดคงเหลือ `check (balance between 0 and amount)` |

**`prepayment_entries`** เพิ่มได้อย่างเดียว ห้ามแก้หรือลบ (trigger แบบเดียวกับเอกสารภาษี)

| `kind` | ผลต่อยอดคงเหลือ | ผูกกับ |
|---|---|---|
| `received` | + | `cash_movement_id` ถ้าเป็นเงินสด |
| `applied` | − | `payment_id` ของบิล |
| `unapplied` | + | `payment_id` เดิม เมื่อยกเลิกบิล |
| `refunded` | − | `refund_id` และ `cash_movement_id` ถ้าคืนเงินสด |
| `forfeited` | − | เหตุผลและผู้อนุมัติ |

คอลัมน์ร่วม: `prepayment_id`, `amount > 0`, `business_date`, `created_by`, `reason`

- trigger ปรับ `prepayments.balance` ใน transaction เดียวกัน แถวถูกล็อก และ `check` กันยอดติดลบ สองเครื่องจึงหักมัดจำก้อนเดียวกันเกินยอดไม่ได้
- ไม่เก็บสถานะ `applied` หรือ `partially_refunded` แบบในสเปก เพราะมัดจำก้อนเดียวถูกหักบางส่วนและคืนบางส่วนพร้อมกันได้ หน้าจอคำนวณป้ายจากรายการเดินบัญชี
- "เก็บเป็นเครดิตครั้งหน้า" คือปล่อยยอดคงเหลือไว้และผูก `customer_id` ไม่ต้องมีตารางเพิ่ม

**`prepayment_refunds`**: `prepayment_id`, `policy_amount` (ตามนโยบาย), `amount` (ที่คืนจริง), `reason` (บังคับเมื่อสองยอดต่างกัน), `method`, `status` (`requested`, `processing`, `done`, `failed`), `provider_ref`, `approved_by`
รายการ `refunded` เกิดเมื่อสถานะเป็น `done` แต่ยอดที่กำลังคืนถูกกันไว้ ไม่ให้นำไปหักบิล

### 4.3 เหมาร้านหรือโซน

- **`venue_zones`**: `name`, `capacity`, `active`
- **`venue_zone_tables`** PK `(zone_id, table_id)` แยกตารางแทน `table_ids` array เพื่อให้มี FK จริง โต๊ะหนึ่งตัวอยู่ได้หลายโซน
- **`venue_packages`**: `pricing` (`per_head`, `flat_fee`, `flat_plus_min_spend`, `min_spend_only`), `price_per_head`, `flat_fee`, `min_spend`, `included_minutes`, `overtime_rate`, `overtime_unit_minutes`, `includes jsonb`

**`venue_bookings`**

| คอลัมน์ | หมายเหตุ |
|---|---|
| `whole_branch` | จริง = กันทุกโซนและทุกโต๊ะ |
| `starts_at`, `ends_at` | เวลางาน |
| `setup_minutes`, `cleanup_minutes` | รวมอยู่ในช่วงที่กันที่ |
| `guests`, `contact_name`, `contact_phone`, `note` | ข้อมูลส่วนบุคคล ลบตามรอบ (หัวข้อ 7) |
| `billing jsonb` | ชื่อ เลขผู้เสียภาษี ที่อยู่ สำหรับใบกำกับภาษี |
| `package_id`, `accepted_quotation_id` | |
| `status` | ดูด้านล่าง |
| `session_id` | โต๊ะรวมของงาน เมื่อเริ่มงาน |

```mermaid
stateDiagram-v2
  [*] --> inquiry
  inquiry --> quoted
  quoted --> confirmed : ลูกค้ารับ และจ่ายมัดจำถ้ามี
  confirmed --> in_progress : เปิดโต๊ะของงาน
  in_progress --> closed : บิลจ่ายครบ
  inquiry --> cancelled
  quoted --> cancelled
  confirmed --> cancelled : คืนหรือริบมัดจำก่อน
```

- **`venue_booking_zones`**: `booking_id`, `zone_id`, `during tstzrange`, `held` พร้อม `EXCLUDE USING gist (zone_id WITH =, during WITH &&) WHERE (held)` จำเป็นสำหรับโซนที่ไม่มีโต๊ะ เช่น สวนหรือเวที
- **`quotations`**: `version`, `status` (`draft`, `sent`, `accepted`, `expired`, `superseded`), `expires_at`, `accepted_at`, `token_hash`, ยอดรวม ส่งแล้วแก้ไม่ได้ ต้องออกเวอร์ชันใหม่ และมีใบที่รับแล้วได้ใบเดียวต่อการเหมา
- **`quotation_lines`**: คัดลอกชื่อและราคาไว้ ราคาในแคตตาล็อกที่เปลี่ยนภายหลังไม่กระทบ

### 4.4 ค่าเข้า

- **`cover_rules`**: `days int[]`, `from_time`, `to_time` (ข้ามเที่ยงคืนได้), `price`, `redeem` (`none`, `item`, `food_credit`), `credit_amount`, `active` และตาราง `cover_rule_items` สำหรับเมนูที่แลกได้
- **`cover_entries`**: `rule_id`, `people`, `free_people`, `free_reason`, `unit_price`, `bill_id`, `code_hash`, `table_session_id` (ผูกภายหลัง), `items_redeemed`, `created_by`

การรับเงินแต่ละแบบ:

| แบบ | บันทึกอย่างไร |
|---|---|
| ค่าเข้าเปล่า | เปิดบิลหน้าประตูทันที บรรทัด `cover` ไม่ต้องมีโต๊ะ ใช้โต๊ะหน้าร้านแบบไม่มีเลขโต๊ะที่มีอยู่ |
| รวมเครื่องดื่ม | เหมือนข้างบน และเพิ่มเครื่องดื่มราคา 0 ในบิลโต๊ะเมื่อแลก |
| เครดิตอาหาร | เข้า `prepayments` แล้วหักเข้าบิลโต๊ะ ส่วนที่ใช้ไม่หมดปิดเป็นบรรทัด `cover` **[รอ Q4]** |

สเปกให้เครดิตค่าเข้าเป็นส่วนลด ข้อเสนอนี้ต่างออกไป เพราะถ้าเก็บค่าเข้าเป็นยอดขายแล้วลดบิลอาหารอีกครั้ง รายงานจะมีทั้งยอดขายค่าเข้าและส่วนลดปลอม

### 4.5 ยอดขั้นต่ำและค่าใช้จ่ายเพิ่ม

- **`min_spend_rules`**: `scope` (`table`, `zone`), เป้าหมาย, วันและเวลา, `amount`, `counts` (`food`, `drink`, `all`), `basis` (`before_discount`, `after_discount`) ส่วนการเหมาใช้ยอดในแพ็กเกจ
- **`charge_items`**: `name`, `method` (`fixed`, `per_hour`, `per_unit`, `per_head`), `price`, `service_chargeable`, `vatable`, `active`

## 5. จุดต่อกับระบบเดิม

### 5.1 การจองโต๊ะ

`reservation_tables` มี `EXCLUDE (table_id, during) WHERE held` กันการจองซ้อนอยู่แล้ว ข้อเสนอคือให้การเหมาจองโต๊ะลงตารางเดียวกัน

| ของเดิม | เปลี่ยน |
|---|---|
| `reservation_tables` | เพิ่ม `id` เป็น PK, `reservation_id` ว่างได้, เพิ่ม `venue_booking_id`, `check` ให้มีเจ้าของเดียว และ unique แยกแต่ละเจ้าของ ตัวกันซ้อนเดิมไม่เปลี่ยน |
| `reservations.status` | เพิ่ม `awaiting_deposit` ซึ่งกันโต๊ะไว้เหมือน `booked` |
| `reservations` | เพิ่ม `hold_until` สำหรับกำหนดจ่าย |
| `app.sync_reservation_hold`, `app.free_tables`, `app.hold_tables`, `seat_reservation`, `retire_dining_table` | แก้ให้รู้จักสถานะและเจ้าของใหม่ |

- **หมดเวลาจ่าย:** ตัวกันซ้อนไม่รู้เวลาปัจจุบัน จึงต้องปล่อยโต๊ะที่ `hold_until` ผ่านแล้วใน transaction ก่อนจองใหม่ทุกครั้ง งานตามรอบมีไว้แจ้งลูกค้าเท่านั้น ถ้างานตามรอบหยุด โต๊ะก็ยังถูกปล่อย
- **เงินเข้าหลังโต๊ะถูกปล่อย:** ลองจองคืนให้ก่อน ถ้าไม่ว่างแล้ว ให้เงินค้างใน `prepayments` และแจ้งผู้จัดการคืนเงิน ห้ามทิ้งรายการ
- **ยืนยันการเหมาที่ชนการจองเดิม:** ฟังก์ชันคืนรายการที่ชนให้ผู้จัดการย้ายหรือยกเลิกก่อน ระบบไม่ยกเลิกของลูกค้าเอง
- **เหมาทั้งร้านแล้วเพิ่มโต๊ะใหม่:** trigger บน `dining_tables` ต้องกันโต๊ะใหม่ให้การเหมาที่ยืนยันแล้วด้วย
- ลูกค้า walk-in ที่นั่งเลยเวลาเริ่มงานไม่อยู่ในตัวกันซ้อน หน้าจอต้องเตือนก่อนเริ่มงาน

### 5.2 บิลและยอด

| ของเดิม | เปลี่ยน |
|---|---|
| `table_sessions` | เพิ่ม `venue_booking_id`, `min_spend`, `min_spend_counts`, `min_spend_basis`, `min_spend_waived_by`, `min_spend_waive_reason` (คัดลอกกฎไว้ตอนเปิดโต๊ะ) |
| `bill_lines.kind` | เพิ่ม `cover`, `venue_fee`, `min_spend`, `charge` |
| `bill_lines` | เพิ่ม `service_chargeable`, `vatable`, `discountable` (ค่าเริ่มต้น true) และ `charge_item_id` |
| `app.compute_totals`, `app.recalc_bill`, `computeBill` ใน TS | แยกยอดตามธงของแต่ละบรรทัด ผลของบิลเดิมที่ทุกธงเป็น true ต้องเท่าเดิมทุกสตางค์ |

- ผูกการเหมาที่ `table_sessions` ไม่ใช่ `bills` แบบในสเปก เพราะบิลที่แยกออกมายังอยู่ใต้โต๊ะเดิม จึงรวมยอดงานได้โดยไม่ต้องคัดลอกค่า
- ธงของบรรทัดต้องมีก่อนปล่อยใช้จริง แม้คำตอบ **[Q5, Q6]** ยังไม่มา เพราะใส่ทีหลังจะต้องแก้บิลที่ออกไปแล้ว
- **ส่วนต่างขั้นต่ำ** คิดจากทุกบิลของโต๊ะรวมกัน เป็นบรรทัด `min_spend` เดียวในบิลที่แคชเชียร์เลือก คำนวณใหม่เมื่อรายการเปลี่ยน และหยุดเมื่อบิลใดเริ่มรับชำระแล้ว
- ค่าล่วงเวลาของงานใช้ `charge` ไม่ใช้ `overtime` เดิม ซึ่งเป็นของบุฟเฟต์

### 5.3 หักมัดจำเข้าบิล

```mermaid
sequenceDiagram
  participant C as แคชเชียร์
  participant F as apply_prepayment
  participant B as บิลเดิม
  C->>F: บิล ยอด และรหัสกันซ้ำ
  F->>F: ล็อกบิล แล้วล็อก prepayment
  F->>B: เพิ่ม payments วิธี prepayment (confirmed)
  F->>F: เพิ่ม entry applied และลด balance
  F->>B: app.settle_bill
  B-->>C: จ่ายครบ หรือยอดที่ต้องเก็บเพิ่ม
```

- เพิ่มค่า `prepayment` ใน `payment_method` บิลจึงปิดด้วย `app.settle_bill` เดิม และหนึ่งมัดจำหักได้หลายบิล
- Postgres ใช้ค่า enum ใหม่ใน transaction ที่เพิ่มค่านั้นไม่ได้ ต้องแยก migration
- `record_payment` ต้องปฏิเสธวิธี `prepayment` ให้ผ่าน `apply_prepayment` ทางเดียว
- **หักเป็นขั้นสุดท้าย:** บิลที่มีการชำระแล้วแก้ไขไม่ได้ (`app.bill_for_update`) หน้าจอจึงแสดง "มีมัดจำ" ตั้งแต่ต้น แต่หักจริงตอนเก็บเงิน
- **ยกเลิกบิล:** `void_bill` เพิ่ม entry `unapplied` คืนยอดเข้ามัดจำ และ `app.bill_refunds` ต้องไม่นับส่วนนี้เป็นเงินคืนลูกค้า
- **รับเงินออฟไลน์:** โต๊ะที่มีมัดจำค้างต้องอยู่ในกลุ่มที่เก็บเงินออฟไลน์ไม่ได้ เพราะเครื่องไม่รู้ยอดคงเหลือล่าสุด
- **หัก ณ ที่จ่าย:** เสนอเป็นวิธีชำระ `withholding` พร้อมเลขหนังสือรับรอง เพื่อให้บิลปิดได้ครบยอด **[รอ Q5]**

### 5.4 ลิ้นชัก ปิดรอบ และรายงาน

| เหตุการณ์ | ลิ้นชัก | เงินรับวันนั้น | ยอดขาย |
|---|---|---|---|
| รับมัดจำเงินสด | `pay_in` ผูกกับ entry | บรรทัด "รับล่วงหน้า" แยก | ไม่นับ |
| รับมัดจำโอนหรือบัตร | ไม่กระทบ | บรรทัด "รับล่วงหน้า" แยก | ไม่นับ |
| หักเข้าบิล | ไม่กระทบ | ไม่นับซ้ำ | นับเต็มบิล |
| คืนมัดจำเงินสด | `pay_out` ผูกกับ entry | หักจาก "รับล่วงหน้า" | ไม่กระทบ |
| ริบมัดจำ | ไม่กระทบ | ไม่กระทบ | แยกบรรทัด **[รอ Q2]** |

- วิธีผูก `cash_movements` เหมือนใบลดหนี้ สูตรเงินที่ควรมีในลิ้นชักจึงไม่เปลี่ยน
- ต้องแก้ทุกจุดที่รวม `payments` ตามวิธีชำระ: `app.day_totals`, `close_day`, `day_close_history`, `branch_today`, `brand_overview`, `line_report_data`, `branch_day_bills` และเพิ่ม `prepaid_in`, `prepaid_out`, `prepaid_applied` ใน `day_closes`
- วันที่ปิดรอบแล้วไม่เปลี่ยน การคืนเงินนับในวันที่คืน เหมือนใบลดหนี้
- รายงานยอดค้างใช้ `sum(balance)` ของรายการที่ยืนยันแล้ว เห็นเฉพาะผู้มี `report.read`

### 5.5 เอกสารภาษี

ปัจจุบัน `tax_invoices` ผูกบิลละหนึ่งใบ และ `credit_notes` อ้างใบกำกับนั้น โครงเงินด้านบนรองรับได้ทั้งสองทาง:

| คำตอบ Q1 | สิ่งที่ต้องเพิ่ม |
|---|---|
| ออกเอกสารตอนปิดบิล | ไม่ต้องเพิ่ม ใบกำกับเต็มยอดบิล มัดจำเป็นวิธีชำระ |
| ออกเอกสารตอนรับมัดจำ | `tax_invoices` อ้าง `prepayment_id` ได้ เก็บฐานและ VAT ของมัดจำที่รับ ใบวันงานออกเฉพาะส่วนที่เหลือ และการคืนมัดจำต้องมีใบลดหนี้ |

**อย่าเริ่มเก็บมัดจำจริงของร้านที่จด VAT จนกว่าจะได้คำตอบ Q1** เพราะเอกสารย้อนหลังแก้ยากกว่าโครงสร้าง

## 6. สิทธิ์

สิทธิ์ใหม่: `venue.manage`, `deposit.receive`, `deposit.refund`, `cover.collect`
บทบาทใหม่: `door` (ระดับสาขา ใช้ PIN, rank 10)

| การกระทำ | เจ้าของ / ผู้จัดการแบรนด์ | ผู้จัดการสาขา | แคชเชียร์ | หน้าประตู | เสิร์ฟ / ครัว |
|---|---|---|---|---|---|
| เปิดโมดูล ตั้งนโยบายมัดจำ | เจ้าของ | - | - | - | - |
| โซน แพ็กเกจ กฎค่าเข้า ใบเสนอราคา | ได้ | ได้ | - | - | - |
| รับมัดจำ หักเข้าบิล เพิ่มค่าใช้จ่าย | ได้ | ได้ | ได้ | - | - |
| เก็บค่าเข้า | ได้ | ได้ | ได้ | ได้ | - |
| คืน ริบ ยกเว้น พร้อมเหตุผล | ได้ | ได้ | - | - | - |
| ยอดมัดจำค้างรวม | ได้ | ได้ | - | - | - |

- แคชเชียร์เห็นมัดจำเฉพาะของการจองที่กำลังรับเงินหรือของวันนี้ ไม่เห็นยอดรวม ตามกฎเดิมที่พนักงานเห็นเฉพาะวันนี้
- หน้าประตูเห็นจำนวนคน ไม่เห็นยอดเงินรวม
- ทุกตารางเงินมี trigger `audit` และเพิ่มประเภทคืน ริบ และยกเว้นในหน้าประวัติการแก้ไข

## 7. ความปลอดภัยและข้อมูลส่วนบุคคล

- ลิงก์ลูกค้า (จ่ายมัดจำ ใบเสนอราคา) เก็บเฉพาะ hash หมดอายุได้ จำกัดจำนวนครั้ง และแสดงเฉพาะรายการของตัวเอง
- ฟังก์ชันรับเงินทุกตัวรับรหัสจากเครื่อง ส่งซ้ำได้ผลเดิม และ webhook ต้องตรวจยอดกับผู้ให้บริการก่อนยืนยัน
- ชื่อและเบอร์ใน `venue_bookings` ลบตามรอบเหมือน `purge_reservations` (90 วันหลังงาน) ยกเว้นข้อมูลในเอกสารภาษีที่ต้องเก็บตามกฎหมาย และต้องเพิ่มใน `docs/privacy/data-retention.md`

## 8. จุดต่อสำหรับเฟส 2 และ 3

- `events` เป็นตารางใหม่ และเพิ่ม `event_id` ใน `venue_bookings`, `cover_rules`, `table_sessions`
- `ticket_orders` เป็นแหล่งที่มาใหม่ของ `prepayments` บัตรที่รวมเครดิตหรือโต๊ะจึงหักเข้าบิลด้วยทางเดิม
- โควตาบัตรตัดด้วยตัวนับที่ล็อกแถว แบบเดียวกับเลขเอกสารภาษี
- กำไรต่องานรวมจาก `table_sessions.event_id` บวก entry `forfeited` ลบ `event_costs`
- ส่วนแบ่งศิลปินอ่านจากข้อมูลข้างบน ไม่แก้ตารางเงิน

## 9. คำถามที่ยังเปิด

### นักบัญชี (11 ข้อในสเปก)

| ข้อ | เรื่อง | กระทบส่วนไหน | กั้น MVP |
|---|---|---|---|
| Q1 | เอกสารตอนรับมัดจำหรือปิดบิล | `tax_invoices`, `credit_notes` (5.5) | ใช่ |
| Q2 | มัดจำที่ริบ | entry `forfeited`, เอกสาร, รายงาน | ใช่ |
| Q3 | จุดรับรู้ VAT ของบัตร | เฟส 2 | ไม่ |
| Q4 | ค่าเข้าที่เป็นเครดิตอาหาร | `cover_entries` แบบ `food_credit` | เฉพาะแบบนี้ |
| Q5 | VAT ค่าเช่าสถานที่ และหัก ณ ที่จ่าย | `vatable`, วิธีชำระ `withholding` | ใช่ |
| Q6 | ค่าบริการบนค่าเข้าและส่วนต่าง | `service_chargeable` | ใช่ |
| Q7, Q8 | ส่วนแบ่งศิลปิน ใครเป็นผู้ขาย | เฟส 3 | ไม่ |
| Q9 | ค่าธรรมเนียมที่ผู้ซื้อจ่าย | เฟส 2 | ไม่ |
| Q10 | เอกสารของร้านที่ไม่จด VAT | ข้อความบนใบรับเงินมัดจำ | ควรได้ก่อน |
| Q11 | ภาษีเฉพาะของการแสดง | อาจต้องมีบรรทัดภาษีเพิ่ม | ก่อนเก็บค่าเข้างานแสดง |

สเปกไม่ได้นับ Q4 เป็นเงื่อนไขของ MVP แต่ค่าเข้าแบบเครดิตอาหารอยู่ใน MVP เสนอให้เปิดเฉพาะ "ค่าเข้าเปล่า" และ "รวมเครื่องดื่ม" ก่อน แบบเครดิตรอคำตอบ

### เจ้าของผลิตภัณฑ์

1. **เงินลูกค้าเข้าบัญชีใคร** Omise ที่มีตอนนี้ใช้รับค่าแพ็กเกจเข้าบัญชีเรา ยังไม่มีทางรับเงินแทนร้าน เสนอให้ MVP โอนเข้าบัญชีของร้านแล้วพนักงานกดยืนยัน ส่วนการจ่ายออนไลน์ให้ร้านมีบัญชี Omise ของตัวเอง การถือเงินแทนร้านต้องปรึกษากฎหมายก่อน
2. **มัดจำใช้ข้ามสาขาได้ไหม** ร่างนี้ใช้ได้เฉพาะสาขาที่รับ เพราะลิ้นชักและเลขเอกสารแยกตามสาขา
3. **เครดิตที่ค้างหมดอายุไหม** ร่างนี้ไม่หมดอายุ

## 10. ลำดับการสร้างเมื่ออนุมัติ

| ขั้น | งาน | ต้องได้ก่อน |
|---|---|---|
| 1 | ธงของบรรทัดบิล บรรทัดชนิดใหม่ และค่าใช้จ่ายเพิ่ม | - |
| 2 | `tenant_modules` และสิทธิ์ใหม่ | - |
| 3 | บัญชีเงินรับล่วงหน้า หักเข้าบิล ปิดรอบ คืนเงิน | Q1, Q2 |
| 4 | มัดจำการจองโต๊ะ | ขั้น 3 |
| 5 | ค่าเข้า และยอดขั้นต่ำ | Q6 |
| 6 | โซน การเหมา ใบเสนอราคา ปฏิทิน | ขั้น 3, Q5 |

เทสต์ที่ต้องมีตั้งแต่แรก: ยอดบิลเดิมไม่เปลี่ยน, หักมัดจำพร้อมกันสองเครื่อง, ยกเลิกบิลแล้วมัดจำกลับมา, การเหมาชนการจอง, ร้านหนึ่งอ่านข้อมูลอีกร้านไม่ได้, และเงินสดในลิ้นชักตรงหลังรับและคืนมัดจำ
