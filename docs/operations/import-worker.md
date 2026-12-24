# เปิดใช้ตัวนำเข้าข้อมูล (import worker)

ตัวนำเข้าคือโปรแกรม Go ใน `tools/migrator` ที่หน้า `/setup/import/<ร้าน>` เรียกใช้ ทำงานเป็นคอนเทนเนอร์เล็กตัวเดียว
ที่ตกลงไว้: รันที่สิงคโปร์ ใกล้ฐานข้อมูล ถ้าไม่มีใครนำเข้า เครื่องจะหยุดเองและไม่คิดค่าเครื่อง

คนที่ถือบัญชี Google Cloud และ Supabase เป็นคนทำขั้นตอนนี้ ห้ามใส่รหัสในไฟล์ ในแชต หรือใน git

## 1. ให้ role `migrator` เข้าฐานข้อมูลได้

สร้างรหัสยาวจากโปรแกรมจัดการรหัสผ่าน (ใช้เฉพาะตัวอักษรกับตัวเลข จะได้ไม่ต้องแปลงใน URL)
เปิด `psql` ต่อฐานข้อมูลจริงแล้วรันสองคำสั่งนี้ `\password` จะถามรหัสโดยไม่ทิ้งรหัสไว้ใน log

```
\password migrator
alter role migrator login;
```

URL ที่ใช้คือ **Session pooler (port 5432)** จากปุ่ม Connect ของ Supabase เปลี่ยนชื่อผู้ใช้เป็น `migrator.<ref>`
อย่าใช้ port 6543 เพราะตัวนำเข้าต้องใช้ session เดิมตลอดขั้นตอน

## 2. เก็บความลับใน Secret Manager

```sh
gcloud config set project <PROJECT>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud iam service-accounts create rm-import-worker

# แต่ละคำสั่งรอรับค่า: วาง แล้วกด Ctrl-D (ไม่ขึ้นบรรทัดใหม่ท้ายค่า)
gcloud secrets create migrator-database-url --data-file=-
gcloud secrets create migrator-token --data-file=-      # ตัวสุ่ม 32 ตัวขึ้นไป เช่น openssl rand -hex 32

for s in migrator-database-url migrator-token; do
  gcloud secrets add-iam-policy-binding $s --role roles/secretmanager.secretAccessor \
    --member "serviceAccount:rm-import-worker@<PROJECT>.iam.gserviceaccount.com"
done
```

## 3. ส่งขึ้น Cloud Run

```sh
cd tools/migrator
gcloud run deploy rm-import-worker --source . --region asia-southeast1 \
  --service-account rm-import-worker@<PROJECT>.iam.gserviceaccount.com \
  --memory 1Gi --cpu 1 --timeout 310 --concurrency 4 --min-instances 0 --max-instances 1 \
  --set-env-vars MIGRATOR_STORAGE_ORIGIN=https://<ref>.supabase.co \
  --set-secrets MIGRATOR_DATABASE_URL=migrator-database-url:latest,MIGRATOR_TOKEN=migrator-token:latest \
  --allow-unauthenticated
```

- `--allow-unauthenticated` เพราะเว็บของเราไม่ได้ใช้บัญชี Google ตัวนำเข้าตรวจ `MIGRATOR_TOKEN` และตั๋วใช้ครั้งเดียวจากฐานข้อมูลเองทุกคำขอ
- ตัวนำเข้าทำได้ทีละ 2 งาน ที่เกินจะได้คำตอบว่าไม่ว่าง จึงให้ concurrency มากกว่า 2 และมีเครื่องเดียว

## 4. ต่อกับเว็บ

ตั้งค่าใน Vercel (Production, แบบ Sensitive) แล้ว deploy ใหม่: `MIGRATOR_URL` = URL ที่ Cloud Run ให้มา, `MIGRATOR_TOKEN` = ค่าเดียวกับข้อ 2
และให้มีงานรายวันเรียก `/api/v1/jobs/import-cleanup`

## 5. ตรวจ

- `curl -s -o /dev/null -w '%{http_code}' -X POST <URL>/v1/steps` ต้องได้ `401`
  (อย่าใช้ `/healthz` จากข้างนอก Cloud Run กันบาง path ที่ลงท้ายด้วย z ไว้เอง)
- นำเข้าร้านทดสอบด้วยไฟล์ `import-template.xlsx` จนจบ แล้วดูว่า log ไม่มีชื่อหรือเบอร์โทร

เปลี่ยนรหัส: เพิ่ม version ใหม่ของ secret แล้ว deploy ซ้ำ ปิดชั่วคราว: ลบ `MIGRATOR_URL` ใน Vercel หน้านำเข้าจะบอกว่ายังไม่เปิดใช้
