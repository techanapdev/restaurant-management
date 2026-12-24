# ขึ้นเดโมที่เชื่อม LINE จริง

สำหรับเดโมเท่านั้น ข้อมูลเป็นข้อมูลสมมติ ใช้โปรเจกต์ Supabase และ Vercel แยกจากของจริง (ของจริงทำตาม [go-live-checklist.md](go-live-checklist.md))

## 1. เตรียมไฟล์ (ทำในเครื่อง ไม่ส่งอะไรออกไป)

```bash
node tools/demo/prepare.mjs https://<ชื่อเดโม>.vercel.app
```

ได้โฟลเดอร์ `.demo/` ซึ่งไม่ถูก commit: ข้อมูลร้านเดโมพร้อมรหัสผ่านและ PIN ที่สุ่มใหม่ ตัวตั้งเวลา และรายการบัญชี
**ห้ามใช้ `supabase/seed.sql` ตรงๆ** เพราะรหัสผ่านในนั้นเปิดเผยอยู่ใน repo

## 2. Supabase

1. สร้างโปรเจกต์ใหม่ที่ Singapore แล้ว `supabase link --project-ref <ref>` และ `supabase db push`
2. เปิด SQL Editor วาง `.demo/seed.sql` แล้วรัน (ครั้งเดียว) จากนั้นลบ query นั้นทิ้ง เพราะมีรหัสผ่านอยู่ (ข้อ 4 ก็เช่นกัน)
3. Authentication → URL Configuration: Site URL เป็นที่อยู่เดโม และเพิ่ม `https://<เดโม>/**`
4. หลังเว็บขึ้นแล้ว วาง `.demo/jobs.sql` แล้วรัน: ฐานข้อมูลจะเรียกงานตามเวลาแทน Vercel (แผนฟรีของ Vercel ตั้งเวลาได้แค่วันละครั้ง)
   ตรวจว่าทำงานด้วย `select status_code, count(*) from net._http_response group by 1;` ต้องเป็น 200

## 3. Vercel

1. นำเข้า repo ตั้ง Root Directory เป็น `apps/web`
2. ใส่ค่าใน `.demo/vercel.env` และ `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` จากโปรเจกต์เดโม
3. `NEXT_PUBLIC_SITE_URL` ถูกฝังตอน build ถ้าที่อยู่เปลี่ยนต้อง deploy ใหม่ และรัน `prepare.mjs` กับ `jobs.sql` ใหม่ด้วย

## 4. LINE

ทำตาม [line-setup.md](../line-setup.md) ช่องทาง LINE Login กับ Messaging API ต้องอยู่ใน **Provider เดียวกัน** (ย้ายทีหลังไม่ได้)
แล้วใส่ค่าที่หน้า **เชื่อม LINE** ของร้านในระบบเอง

## 5. ซ้อมก่อนวันจริง

- เข้าสู่ระบบด้วยบัญชีใน `.demo/accounts.txt` และ PIN
- สแกน QR โต๊ะจากมือถือจริง สั่งอาหาร ดูออเดอร์เข้าครัว เก็บเงิน
- สมัครสมาชิกผ่าน LINE จริง เปิดการ์ดสมาชิก รับแต้มหลังจ่าย
- ปิดวันแล้วดูสรุปใน LINE ของร้าน
- เชื่อม Claude หรือ ChatGPT ที่หน้า **เชื่อมระบบอื่น** ถามยอดขาย แล้วลองแก้ราคาหนึ่งเมนู

## 6. หลังเดโม

หยุดงานตามเวลา: `select cron.unschedule(jobname) from cron.job where jobname like 'demo-%';` แล้วหยุดโปรเจกต์ทั้งสอง และลบ `.demo/`
