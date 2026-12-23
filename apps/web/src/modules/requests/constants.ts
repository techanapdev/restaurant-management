/** Request values shared by server and client code (no zod here: client bundles stay small). */
export const REQUEST_STATUSES = ["new", "contacted", "won", "lost"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** `won` is a sale for someone new, and simply "done" for a shop already with us. */
export const statusLabel = (s: RequestStatus, fromShop = true) =>
  ({ new: "ใหม่", contacted: "กำลังดำเนินการ", won: fromShop ? "เสร็จแล้ว" : "เปิดร้านแล้ว", lost: "ปิดโดยไม่ดำเนินการ" })[s];
/** The same statuses over a mixed list. */
export const STATUS_TAB: Record<RequestStatus, string> = { new: "ใหม่", contacted: "กำลังดำเนินการ", won: "เสร็จแล้ว", lost: "ปิดแล้ว" };
export const STATUS_TONE: Record<RequestStatus, "warn" | "info" | "success" | "neutral"> = { new: "warn", contacted: "info", won: "success", lost: "neutral" };

export const REQUEST_TOPICS = ["plan", "payment", "branches", "setup", "other"] as const;
export type RequestTopic = (typeof REQUEST_TOPICS)[number];
export const TOPIC_LABEL: Record<RequestTopic, string> = {
  plan: "เปลี่ยนแพ็กเกจ", payment: "การชำระเงิน", branches: "เพิ่มจำนวนสาขา", setup: "ช่วยตั้งค่าร้าน", other: "เรื่องอื่น",
};

export const PAGE_SIZE = 20;
