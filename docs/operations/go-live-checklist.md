# เช็กลิสต์ก่อนเปิดใช้งานจริง

ทำทีละข้อ ติ๊ก ☐ เป็น ☑ เมื่อเสร็จ เขียนชื่อคนทำและวันที่ไว้ท้ายข้อ
ทุกข้อทำในหน้าเว็บของ Supabase / Vercel ของ **โปรเจกต์จริง (production)** เท่านั้น
ห้ามแก้ `supabase/config.toml` เพื่อการนี้ ไฟล์นั้นใช้กับเครื่องนักพัฒนาเท่านั้น

> ข้อที่มีป้าย **[ต้องตัดสินใจ]** ต้องให้เจ้าของระบบเลือกก่อน ดูหัวข้อ "เรื่องที่ต้องตัดสินใจ" ท้ายไฟล์

## 1. Supabase: การเข้าสู่ระบบ (Authentication)

เปิด Supabase → โปรเจกต์ production → **Authentication**

- ☐ **รหัสผ่าน** (Sign In / Providers → Email)
  - Minimum password length: **12** (ตรงกับ `supabase/config.toml` และฟอร์มสมัคร ตาม NIST SP 800-63B / OWASP: เน้นความยาว ไม่บังคับผสมตัวอักษร)
  - Password requirements: **ไม่ต้องเลือก** (ปล่อยว่าง)
  - เปิด **Prevent use of leaked passwords** (ต้องเป็นแผน Pro ขึ้นไป)
- ☐ **ยืนยันอีเมล**: เปิด **Confirm email**
  - ⚠️ ก่อนเปิด ต้องแก้หน้าเชิญให้รับลิงก์ยืนยันได้ (ดูข้อ 7) ไม่งั้นคนที่สมัครผ่านลิงก์เชิญจะกดลิงก์ในอีเมลแล้วกลับมาเจอฟอร์มเดิม
  - บัญชี PIN ของพนักงานหน้าร้านไม่โดนผลกระทบ (ระบบสร้างแบบยืนยันแล้ว)
- ☐ **ปิดการสมัครเอง** (Allow new users to sign up = ปิด) **[ต้องตัดสินใจ]**
  - ตอนนี้หน้าเชิญ `/invite/<token>` สร้างบัญชีด้วยการสมัครเอง ถ้าปิดสวิตช์นี้ **คนที่ได้รับเชิญจะสร้างบัญชีไม่ได้**
  - ทำได้หลังจากเปลี่ยนให้ระบบสร้างบัญชีให้ตอนรับคำเชิญเท่านั้น (ดูข้อ 7)
- ☐ **MFA สำหรับผู้ดูแลแพลตฟอร์ม** (Multi-Factor → TOTP = Enabled) **[ต้องตัดสินใจ]**
  - การเปิดในหน้านี้แค่ "อนุญาต" ให้ใช้ แอปยังไม่มีหน้าลงทะเบียนและหน้าถามรหัส 6 หลัก และฐานข้อมูลยังไม่ได้บังคับ
  - ระหว่างนี้: บัญชี platform admin ใช้รหัสผ่านยาว 16 ตัวขึ้นไปจากโปรแกรมจัดการรหัสผ่าน และมีให้น้อยคนที่สุด
- ☐ **URL Configuration**
  - Site URL: `https://<โดเมนจริง>` (เช่น `https://app.example.co.th`)
  - Redirect URLs: เพิ่ม `https://<โดเมนจริง>/invite/**` เท่านั้น (ไม่ใส่ `*` ทั้งโดเมน, ไม่ใส่ `localhost`)
  - ถ้าใช้ preview ของ Vercel ทดสอบ ให้ใช้โปรเจกต์ Supabase แยก ไม่ใช่ production
- ☐ **SMTP** (Emails → SMTP Settings): ใส่ผู้ให้บริการส่งอีเมลของเราเอง (เช่น Amazon SES, Resend, Postmark)
  - อีเมลของ Supabase เองส่งได้ไม่กี่ฉบับต่อชั่วโมง และใช้เฉพาะทดสอบ
  - ผู้ส่ง: `no-reply@<โดเมนจริง>` ตั้ง SPF / DKIM ที่ DNS ตามที่ผู้ให้บริการบอก
  - แก้ข้อความอีเมล (Emails → Templates) เป็นภาษาไทย อย่างน้อย Confirm signup และ Reset password
- ☐ **Rate limits** (Rate Limits)
  - ดูค่า "sign-ups and sign-ins" และ "token verifications" (ค่าเริ่มต้นราว 30 ครั้ง / 5 นาที / IP)
  - ⚠️ การเข้าสู่ระบบด้วยรหัสผ่านและด้วย PIN ถูกเรียกจาก **เซิร์ฟเวอร์ Vercel** ไม่ใช่จากเครื่องลูกค้า Supabase จึงอาจนับทุกร้านเป็น IP เดียวกัน
    ลองเข้าสู่ระบบด้วย PIN ติดกัน 40 ครั้งบน preview ก่อนเปิดจริง ถ้าโดนบล็อก ให้เพิ่มค่าหรือให้นักพัฒนาส่ง IP จริงต่อไป
  - Email sent: ตั้งตามโควตาของผู้ให้บริการ SMTP (เริ่มที่ 100/ชั่วโมง)

## 2. Supabase: ฐานข้อมูลและความปลอดภัย

- ☐ Postgres เป็นรุ่น **17.12 ขึ้นไป** (Project Settings → Infrastructure) ให้ไม่เก่ากว่ารุ่นที่ใช้ทดสอบใน `supabase/postgres-version`

- ☐ ใช้แผน **Pro** ขึ้นไป และ region **Singapore (ap-southeast-1)** ให้ใกล้กับ Vercel (`apps/web/vercel.json` ตั้ง `sin1`)
- ☐ ใส่ migration ทั้งหมด: `supabase link --project-ref <ref>` แล้ว `supabase db push` จาก root ของ repo
  แล้วเช็กด้วย `supabase migration list` ว่าทุกบรรทัดมีทั้ง Local และ Remote
- ☐ (เดโมไม่ใช่ของจริง ให้ทำตาม [demo.md](demo.md) ในโปรเจกต์แยก)
- ☐ **ห้ามใส่ `supabase/seed.sql` ใน production** (มีบัญชีเดโมและรหัสผ่านที่เปิดเผย)
- ☐ Database → Settings: เปิด **Enforce SSL**
- ☐ Advisors → Security Advisor: ไม่มีรายการระดับ ERROR
- ☐ บทบาท `migrator` ไม่มีรหัสผ่าน จนกว่าจะเปิดหน้านำเข้าข้อมูล ถ้าเปิด: ตั้งรหัสผ่านแบบสุ่มไว้ที่ตัว worker ที่เดียว
  ตั้ง `MIGRATOR_URL` กับ `MIGRATOR_TOKEN` ที่ Vercel และตั้งตัวตั้งเวลาเรียก `/api/v1/jobs/import-cleanup` วันละครั้ง
  (ดู `tools/migrator/README.md`) ถ้าไม่ตั้ง หน้านำเข้าจะปิดอยู่
- ☐ สำรองข้อมูล: ทำตาม [backup-and-restore.md](backup-and-restore.md) ข้อ 1–2 **ก่อน** เปิดร้านแรก

## 3. Vercel: ค่าตั้ง (Environment Variables)

Vercel → Project → Settings → Environment Variables → เลือก **Production**

| ชื่อ | ค่า | ลับ? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` (Supabase → Project Settings → API) | ไม่ลับ |
| `NEXT_PUBLIC_SITE_URL` | โดเมนจริง เช่น `https://<โดเมน>` ไม่มี `/` ปิดท้าย ใช้ใน canonical, sitemap และลิงก์พรีวิวของหน้า landing | ไม่ลับ |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ค่า `sb_publishable_…` | ไม่ลับ |
| `SUPABASE_SECRET_KEY` | ค่า `sb_secret_…` | **ลับ** ติ๊ก Sensitive |
| `SENTRY_DSN` | ว่างไว้ก่อน (ดูข้อ 5) | **ลับ** |
| `ERROR_WEBHOOK_URL` | ว่างไว้ก่อน (ดูข้อ 5) | **ลับ** |
| `ERROR_WEBHOOK_TOKEN` | ว่างไว้ได้ | **ลับ** |

- ☐ ใส่ครบทุกตัว ตัวอย่างอยู่ที่ `apps/web/.env.example`
- ☐ ค่าใน Preview ชี้ไปโปรเจกต์ Supabase ทดสอบ **ไม่ใช่** production
- ☐ ห้ามมีค่าใดขึ้นต้น `NEXT_PUBLIC_` ที่เป็นความลับ (ค่าเหล่านี้ไปถึงเบราว์เซอร์)
- ☐ Deploy ใหม่หลังแก้ค่า (ค่าใหม่มีผลกับ deploy ถัดไปเท่านั้น)
- ☐ ผูกโดเมนจริง และเปิด HTTPS (Vercel ทำให้เอง)

## 4. หลัง deploy: ตรวจว่าใช้ได้

- ☐ `curl -i https://<โดเมนจริง>/api/v1/health` ต้องได้ `200` และ `{"data":{"status":"ok","database":"ok"}}`
  (ได้ `503` = ต่อฐานข้อมูลไม่ได้ ตรวจค่าในข้อ 3)
- ☐ เปิดหน้าเว็บ ดูหัวข้อ response (DevTools → Network → เอกสารแรก) ต้องมี
  `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
  (ตั้งไว้แล้วใน `apps/web/src/lib/security-headers.ts` ผ่าน `apps/web/next.config.ts` ไม่ต้องทำอะไรเพิ่ม)
- ☐ ตั้งตัวเฝ้าระบบ (เช่น UptimeRobot, Better Stack) ให้เรียก `/api/v1/health` ทุก 1 นาที แจ้งเตือนเมื่อพัง 2 ครั้งติด
- ☐ ทดสอบครบวงจรหนึ่งรอบกับร้านทดสอบ: สร้างร้าน → เชิญเจ้าของ → รับคำเชิญ → ลงทะเบียน iPad → เข้าด้วย PIN → เปิดโต๊ะ → สั่งอาหาร → ครัวได้รับ → พิมพ์ → ชำระเงิน → ปิดยอด

## 5. เปิดระบบแจ้งเตือนข้อผิดพลาด

ระบบเขียนข้อผิดพลาดทุกครั้งลง log ของ Vercel แล้ว (Vercel → Logs ค้นคำว่า `"level":"error"`)
ถ้าอยากให้แจ้งเตือนออกไปข้างนอก ใส่ค่าใดค่าหนึ่งหรือทั้งสองค่า แล้ว deploy ใหม่:

- **Sentry**: สร้างโปรเจกต์ (แพลตฟอร์ม Next.js) → Settings → Client Keys (DSN) → คัดลอก DSN ใส่ `SENTRY_DSN`
  ไม่ต้องติดตั้งอะไรในโค้ดเพิ่ม
- **Webhook ทั่วไป** (Slack, Discord, Google Chat, ระบบของเราเอง): ใส่ URL ใน `ERROR_WEBHOOK_URL`
  ระบบส่ง `POST` เป็น JSON `{ "text": "<สรุปหนึ่งบรรทัด>", "event": {…} }`
  ถ้าปลายทางต้องการรหัส ใส่ใน `ERROR_WEBHOOK_TOKEN` (ส่งเป็น `Authorization: Bearer …`)

สิ่งที่ส่งออกไป: ชื่อและข้อความของข้อผิดพลาด (ลบอีเมล เบอร์โทร โทเค็น รหัสผ่านออกแล้ว), stack ย่อ,
method, เส้นทาง (ไม่มี query string, ลิงก์ QR/คำเชิญถูกปิดเป็น `[token]`), `requestId` ของ API,
รหัสข้อผิดพลาดฐานข้อมูล, environment และ commit
**ไม่ส่ง**: คุกกี้, header, ข้อมูลที่ผู้ใช้ส่งมา, ชื่อ, เบอร์โทร, อีเมล

ทดสอบหลังเปิด: ใน Vercel → Logs ค้น `requestId` จากหัวข้อ `X-Request-Id` ของคำขอที่พัง จะเจอเหตุการณ์เดียวกันใน Sentry/webhook
โค้ด: `apps/web/src/instrumentation.ts`, `apps/web/src/lib/observability/report-error.ts`,
การลบข้อมูลส่วนตัว `packages/platform/src/observability/index.ts`

## 6. คนและการติดต่อ

- ☐ กรอกตาราง "ใครรับผิดชอบ" ใน [incident-runbook.md](incident-runbook.md)
- ☐ บัญชี Supabase / Vercel / ผู้ให้บริการอีเมล / Sentry: มีเจ้าของอย่างน้อย 2 คน และทุกคนเปิด 2FA ของบัญชีนั้น
- ☐ ซ้อมกู้ข้อมูลหนึ่งครั้ง ([backup-and-restore.md](backup-and-restore.md) ข้อ 4) ก่อนเปิดร้านแรก

## 7. งานในโค้ดที่ต้องเสร็จก่อนเปิดการตั้งค่าที่เข้มขึ้น

| ก่อนเปิด | ต้องแก้ | ไฟล์ |
|---|---|---|
| Confirm email | หน้าเชิญต้องแลก `?code=` จากลิงก์ในอีเมลเป็น session (`exchangeCodeForSession`) หรือใช้แบบ `token_hash` + `verifyOtp`; หน้าเข้าสู่ระบบควรบอก "ยังไม่ได้ยืนยันอีเมล" แทน "รหัสผ่านไม่ถูกต้อง" | `apps/web/src/app/invite/[token]/`, `apps/web/src/app/login/actions.ts` |
| ปิดการสมัครเอง | ให้เซิร์ฟเวอร์สร้างบัญชีตอนรับคำเชิญ (หลังตรวจโทเค็นคำเชิญแล้ว) แทน `signUp` ของผู้ใช้ | `apps/web/src/modules/access/server/invitation-service.ts` + หน้าเชิญ |
| MFA ผู้ดูแลแพลตฟอร์ม | หน้าลงทะเบียน TOTP + หน้าใส่รหัส + ให้ `app.is_platform_admin()` ต้องการ `aal2` | migration ใหม่ + `apps/web/src/app/login/` |

## เรื่องที่ต้องตัดสินใจ

1. ปิดการสมัครเองเลยไหม (ต้องทำงานข้อ 7 ก่อน) หรือเปิดไว้ช่วงแรก (คนสมัครเองได้บัญชีเปล่า เข้าร้านไหนไม่ได้)
2. รหัสผ่านขั้นต่ำ 10 หรือ 12 ตัว
3. บังคับ MFA กับใครบ้าง: เฉพาะ platform admin / ทีมเซตอัป / เจ้าของร้านด้วย
4. ใช้ Sentry, webhook หรือทั้งสองอย่าง
5. ผู้ให้บริการ SMTP และโดเมนผู้ส่ง

## สมัครเอง (self sign-up)

- [ ] เปิด **Confirm email** ใน Supabase Auth ของ production (ในเครื่องปิดไว้ `enable_confirmations = false` เพื่อทดสอบ) ไม่อย่างนั้นใครก็สมัครด้วยอีเมลคนอื่นได้ `start_trial` ปฏิเสธบัญชีที่ยังไม่ยืนยันอีเมลอยู่แล้ว
- [ ] ใส่ `<NEXT_PUBLIC_SITE_URL>/auth/callback` ใน Redirect URLs ของ Supabase Auth
- [ ] ตั้ง SMTP ของเราเองใน Supabase Auth (ตัวส่งอีเมลที่มากับ Supabase จำกัดจำนวนต่อชั่วโมงและไม่เหมาะกับลูกค้าจริง)
- [ ] แก้ข้อความอีเมลยืนยันเป็นภาษาไทยและใช้ชื่อสินค้าจริง
