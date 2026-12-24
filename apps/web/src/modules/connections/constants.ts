export const EVENTS = ["bill.paid", "bill.voided", "day.closed"] as const;
export type WebhookEvent = (typeof EVENTS)[number];
export const EVENT_LABELS: Record<WebhookEvent | "ping", string> = {
  "bill.paid": "บิลจ่ายครบ", "bill.voided": "ยกเลิกบิลที่จ่ายแล้ว", "day.closed": "ปิดรอบ", ping: "ทดสอบ",
};

/** Where the AI apps we know publish who they are; any other gets a warning before it is let in. */
export const KNOWN_APP_SITES: readonly string[] = ["claude.ai", "chatgpt.com"];

/** What the owner agrees to, in plain words. */
export const SCOPE_LABELS = {
  "shop.read": ["อ่านยอดขาย เมนู ราคา และพฤติกรรมการสั่ง", "แก้อะไรในร้านไม่ได้", "ไม่เห็นชื่อหรือเบอร์ลูกค้าและพนักงาน"],
} as const;
