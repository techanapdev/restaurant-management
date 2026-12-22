# สำรองและกู้คืนข้อมูล

ข้อมูลทั้งหมดของทุกร้านอยู่ในฐานข้อมูล Supabase โปรเจกต์ production โปรเจกต์เดียว
รูปเมนูและรูปโปรไฟล์อยู่ใน Supabase Storage (แยกจากฐานข้อมูล)

**ไฟล์สำรองมีข้อมูลส่วนตัวครบ** (ชื่อ เบอร์โทรสมาชิก อีเมล ยอดขาย ข้อมูลใบกำกับภาษี บัญชีผู้ใช้)
จึงเก็บได้เฉพาะในที่เก็บที่บริษัทเป็นเจ้าของ เข้ารหัส และจำกัดคนเข้าถึง
ห้ามเก็บไว้ในเครื่องส่วนตัว ห้ามส่งทางแชต/อีเมล ห้ามตัดบางตารางออกเพื่อ "ให้ปลอดภัย" (ไฟล์ที่ไม่ครบกู้คืนไม่ได้)

## เป้าหมาย (เสนอ, ให้เจ้าของระบบยืนยัน)

| | เป้าหมาย | หมายความว่า |
|---|---|---|
| RPO (ข้อมูลหายได้มากสุด) | **5 นาที** ด้วย PITR; 24 ชม. ถ้าเหลือแต่ไฟล์สำรองรายวัน | ร้านอาจต้องคีย์บิลย้อนหลังไม่เกินช่วงนี้ |
| RTO (กลับมาใช้ได้ภายใน) | **4 ชั่วโมง** | ระหว่างนี้ POS ยังรับออร์เดอร์แบบออฟไลน์ได้ (เก็บในเครื่องแล้วส่งทีหลัง) แต่ชำระเงิน/ครัวผ่านระบบไม่ได้ |
| ซ้อมกู้ข้อมูล | ทุก 3 เดือน และก่อนเปิดร้านแรก | |

## 1. เปิด Point-in-Time Recovery (PITR)

1. Supabase → โปรเจกต์ production → **Project Settings → Add-ons → Point in Time Recovery**
2. เลือกเก็บย้อนหลัง **7 วัน** (ขั้นต่ำ) ต้องเป็นแผน Pro และ compute ขนาด Small ขึ้นไป
3. เช็กที่ **Database → Backups → Point in Time** ว่ามีช่วงเวลาที่กู้ได้แสดงอยู่

PITR กู้ "ทับ" โปรเจกต์เดิม ใช้เมื่อข้อมูลเสียทั้งระบบเท่านั้น (ดูข้อ 5)

## 2. สำรองรายวันแบบไฟล์ (pg_dump)

เป็นสำเนาที่สองนอก Supabase เผื่อบัญชีหรือโปรเจกต์มีปัญหา ใช้ Supabase CLI (มี pg_dump อยู่ข้างใน)

ค่าที่ต้องมี (เก็บเป็นความลับในระบบที่รันงาน ไม่ใส่ใน repo):
`PROD_DB_URL` = Supabase → Connect → **Session pooler** connection string (มีรหัสผ่านฐานข้อมูล)

```sh
day=$(date -u +%F)
mkdir -p "backup-$day" && cd "backup-$day"
supabase db dump --db-url "$PROD_DB_URL" -f roles.sql --role-only
supabase db dump --db-url "$PROD_DB_URL" -f schema.sql
supabase db dump --db-url "$PROD_DB_URL" -f data.sql --use-copy --data-only
supabase migration list --db-url "$PROD_DB_URL" > migrations.txt   # ไว้เทียบตอนกู้
cd .. && tar czf "backup-$day.tar.gz" "backup-$day"
# เข้ารหัสก่อนส่งออกจากเครื่อง เช่น age / gpg ด้วยกุญแจของบริษัท แล้วลบโฟลเดอร์ที่ไม่ได้เข้ารหัส
```

- ตั้งให้รันทุกวันตอนร้านปิด (เช่น 04:00 น. เวลาไทย) บนเครื่อง/บริการที่บริษัทดูแล (เช่น GitHub Actions แบบ private repo + secret, หรือเซิร์ฟเวอร์ของบริษัท)
- ส่งไฟล์ที่เข้ารหัสแล้วไปที่ bucket ของบริษัท (เช่น S3 / Google Cloud Storage) ที่ **อยู่นอกบัญชี Supabase** เปิด versioning และตั้งให้ลบเองหลัง 35 วัน
- เก็บกุญแจถอดรหัสแยกจาก bucket อย่างน้อย 2 คนเข้าถึงได้
- ถ้างานล้มเหลว ต้องมีแจ้งเตือน (อีเมลหรือ webhook เดียวกับ `ERROR_WEBHOOK_URL`)

**รูปภาพ (Storage)** ไม่อยู่ใน pg_dump: คัดลอก bucket รายสัปดาห์ด้วย S3 compatible access ของ Supabase
(Project Settings → Storage → S3 Access Keys) ไปยัง bucket เดียวกันด้านบน ถ้าไม่มีรูปก็ใช้งานได้ แค่เมนูไม่มีรูป

## 3. ตรวจไฟล์สำรองทุกสัปดาห์ (5 นาที)

- มีไฟล์ของทุกวันในสัปดาห์
- ขนาด `data.sql` ไม่ลดลงผิดปกติ (โตขึ้นเรื่อย ๆ คือปกติ)
- ถอดรหัสไฟล์ล่าสุดได้

## 4. ซ้อมกู้คืนไปที่โปรเจกต์ใหม่ (ทำทุก 3 เดือน)

ไม่แตะ production เลย ทำในโปรเจกต์ใหม่ชื่อ `restore-drill-<วันที่>`

1. Supabase → New project → region **Singapore** แผนเดียวกับ production ตั้งรหัสผ่านฐานข้อมูลใหม่
2. จด connection string ของโปรเจกต์ใหม่ (Session pooler) เป็น `DRILL_DB_URL`
3. ถอดรหัสและแตกไฟล์สำรองล่าสุด แล้วรัน:
   ```sh
   psql "$DRILL_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql
   ```
   ถ้าล้มเพราะ role หรือ extension มีอยู่แล้ว ให้นักพัฒนาดู error ไม่ต้องแก้ไฟล์เอง
4. จับเวลาตั้งแต่ข้อ 1 ถึงข้อนี้ แล้วจดไว้ (เทียบกับ RTO)
5. ตรวจตามข้อ 6 ด้านล่าง
6. (ถ้ามีเวลา) ทำ Vercel preview deployment ที่ตั้ง `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` เป็นของโปรเจกต์ซ้อม
   แล้วเรียก `curl -i https://<preview-url>/api/v1/health` ต้องได้ 200 และลองเข้าสู่ระบบด้วยบัญชีทดสอบของทีมเรา
7. จดผลในตารางท้ายไฟล์ แล้ว **ลบโปรเจกต์ซ้อม** (มีข้อมูลจริง)

## 5. กู้คืนจริง

| เกิดอะไร | ทำอย่างไร |
|---|---|
| ข้อมูลร้านเดียวผิด/หาย (เช่นนำเข้าผิด) | **ห้ามกู้ทั้งระบบ** (ร้านอื่นจะเสียข้อมูลหลังจากนั้น) กู้ไฟล์สำรองไปโปรเจกต์ใหม่ตามข้อ 4 แล้วให้นักพัฒนาคัดลอกเฉพาะแถวของ `tenant_id` นั้นกลับ ดู [incident-runbook.md](incident-runbook.md) "นำเข้าข้อมูลผิด" |
| ฐานข้อมูลเสียทั้งระบบ / ถูกลบ | PITR: Database → Backups → Point in Time → เลือกเวลา **ก่อน** เกิดเหตุ 1–2 นาที → Restore (ระบบจะหยุดระหว่างกู้) |
| โปรเจกต์ Supabase ใช้ไม่ได้ทั้งโปรเจกต์ | กู้ไฟล์สำรองรายวันไปโปรเจกต์ใหม่ตามข้อ 4 → เปลี่ยน env ใน Vercel (ข้อ 3 ใน [go-live-checklist.md](go-live-checklist.md)) → deploy ใหม่ → ตั้ง Authentication ใหม่ตามเช็กลิสต์ข้อ 1 (ค่าเหล่านี้ไม่อยู่ในไฟล์สำรอง) |

หลังกู้คืนจริง: แจ้งร้านว่าบิลช่วงเวลาไหนต้องคีย์ใหม่, ให้ iPad ทุกเครื่องเปิดออนไลน์เพื่อส่งออร์เดอร์ที่ค้างในเครื่อง

## 6. ตรวจอะไรหลังกู้

รันใน SQL editor ของโปรเจกต์ที่กู้มา และของ production (หรือเทียบกับตัวเลขที่จดไว้ตอนสำรอง):

```sql
select (select count(*) from public.tenants)  as tenants,
       (select count(*) from public.branches) as branches,
       (select count(*) from auth.users)      as users,
       (select count(*) from public.bills)    as bills,
       (select count(*) from public.payments) as payments;

-- ยอดชำระที่ยืนยันแล้ว 7 วันล่าสุด ต่อร้าน ต้องตรงกับต้นฉบับ (ถึงเวลาที่สำรอง)
select tenant_id, (created_at at time zone 'Asia/Bangkok')::date as day, sum(amount) as baht
from public.payments
where status = 'confirmed' and created_at > now() - interval '7 days'
group by 1, 2 order by 1, 2;

-- มีบิลล่าสุดใกล้เวลาที่ต้องการกู้
select max(opened_at) at time zone 'Asia/Bangkok' as last_bill from public.bills;
```

- `supabase migration list --db-url "$DRILL_DB_URL"` ต้องตรงกับ `migrations.txt` ในไฟล์สำรอง
- `curl /api/v1/health` = 200 (ถ้าต่อแอปแล้ว)
- เข้าสู่ระบบด้วยบัญชีทดสอบได้ และเห็นเฉพาะร้านของตัวเอง (RLS ทำงาน)
- ตั้งค่า Authentication (ข้อ 1 ในเช็กลิสต์) ครบ เพราะไม่ได้มากับไฟล์สำรอง
- บทบาท `migrator` ไม่มีรหัสผ่าน

## บันทึกการซ้อม

| วันที่ | ใครทำ | ไฟล์สำรองของวันที่ | เวลาที่ใช้ | ผลตรวจข้อ 6 | ปัญหาที่เจอ |
|---|---|---|---|---|---|
| | | | | | |
