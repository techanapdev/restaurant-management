// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

export const PAYMENT_METHODS = ["cash", "promptpay", "card", "transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_LABELS: Record<PaymentMethod | "other", string> = {
  cash: "เงินสด",
  promptpay: "พร้อมเพย์",
  card: "บัตร",
  transfer: "โอน",
  other: "อื่น ๆ",
};
