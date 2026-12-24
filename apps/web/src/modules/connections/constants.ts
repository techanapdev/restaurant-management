export const EVENTS = ["bill.paid", "bill.voided", "day.closed"] as const;
export type WebhookEvent = (typeof EVENTS)[number];
export const EVENT_LABELS: Record<WebhookEvent | "ping", string> = {
  "bill.paid": "บิลจ่ายครบ", "bill.voided": "ยกเลิกบิลที่จ่ายแล้ว", "day.closed": "ปิดรอบ", ping: "ทดสอบ",
};
