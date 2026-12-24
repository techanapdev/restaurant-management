import type { ImportSource } from "@rm/platform/imports";

export const SOURCE: Record<ImportSource, { label: string; description: string }> = {
  "template-v1": { label: "เทมเพลต Excel ของเรา", description: "กรอกเมนู ตัวเลือก ราคาแต่ละสาขา โต๊ะ และสมาชิกในไฟล์เดียว เหมาะกับร้านที่ POS เดิมส่งออกไม่ได้" },
  loyverse: { label: "Loyverse", description: "ไฟล์ CSV ที่ส่งออกจาก Back Office ได้เมนู ลูกค้า และประวัติการขาย" },
  "mapped-v1": { label: "CSV หรือ Excel จากระบบอื่น", description: "เลือกเองว่าคอลัมน์ไหนคืออะไร ได้เมนู สมาชิก และโต๊ะ" },
};

export const PAYMENTS = [
  { value: "cash", label: "เงินสด" }, { value: "promptpay", label: "พร้อมเพย์ / QR" }, { value: "card", label: "บัตร" },
  { value: "transfer", label: "โอน" }, { value: "other", label: "อื่น ๆ" },
] as const;
