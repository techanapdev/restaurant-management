import type { ImportSource } from "@rm/platform/imports";

export const SOURCE: Record<ImportSource, { label: string; description: string }> = {
  "template-v1": { label: "เทมเพลต Excel ของเรา", description: "กรอกเมนู ตัวเลือก ราคาแต่ละสาขา โต๊ะ และสมาชิกในไฟล์เดียว เหมาะกับร้านที่ POS เดิมส่งออกไม่ได้" },
  loyverse: { label: "Loyverse", description: "ไฟล์ CSV ที่ส่งออกจาก Back Office ได้เมนู ลูกค้า และประวัติการขาย" },
  "mapped-v1": { label: "ไฟล์ที่ร้านทำเอง หรือไฟล์จากระบบอื่น", description: "CSV หรือ Excel ทุกหน้าตา ระบบเดาคอลัมน์ให้แล้วแก้ได้ ได้เมนูพร้อมตัวเลือก สมาชิก และโต๊ะ" },
};

export const PAYMENTS = [
  { value: "cash", label: "เงินสด" }, { value: "promptpay", label: "พร้อมเพย์ / QR" }, { value: "card", label: "บัตร" },
  { value: "transfer", label: "โอน" }, { value: "other", label: "อื่น ๆ" },
] as const;
