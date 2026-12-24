export const EVENTS = ["bill.paid", "bill.voided", "day.closed"] as const;
export type WebhookEvent = (typeof EVENTS)[number];
export const EVENT_LABELS: Record<WebhookEvent | "ping", string> = {
  "bill.paid": "บิลจ่ายครบ", "bill.voided": "ยกเลิกบิลที่จ่ายแล้ว", "day.closed": "ปิดรอบ", ping: "ทดสอบ",
};

/** Where the AI apps we know publish who they are; any other gets a warning before it is let in. */
export const KNOWN_APP_SITES: readonly string[] = ["claude.ai", "chatgpt.com"];

/** What the owner agrees to, in plain words. */
export const READ_LINES = ["อ่านยอดขาย เมนู ราคา โปรโมชัน และพฤติกรรมการสั่ง", "ไม่เห็นชื่อหรือเบอร์ลูกค้าและพนักงาน"] as const;
export const WRITE_SCOPES = [
  { scope: "menu.write", label: "แก้เมนูและราคา", short: "แก้เมนู", hint: "เปลี่ยนราคา ตั้งของหมด เปิดปิดและเพิ่มเมนู", wholeShop: false },
  { scope: "promo.write", label: "ตั้งและหยุดโปรโมชัน", short: "โปรโมชัน", hint: "โปรโมชันใหม่ต้องให้คุณอนุมัติในระบบนี้ทุกครั้ง", wholeShop: true },
  { scope: "setup.write", label: "ช่วยตั้งร้าน", short: "ตั้งร้าน", hint: "เตรียมเมนู จุดครัว ตัวเลือก และผังโต๊ะ ให้คุณอนุมัติทั้งชุด", wholeShop: true },
] as const;
