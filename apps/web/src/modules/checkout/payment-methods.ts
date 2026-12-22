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

/**
 * Methods the branch takes at the till (branches.settings.paymentMethods, set on
 * the branch bill-policy page). Unset or unreadable: all of them, as before.
 */
export function acceptedPaymentMethods(settings: unknown): PaymentMethod[] {
  const saved = settings && typeof settings === "object" ? (settings as Record<string, unknown>).paymentMethods : undefined;
  const list = Array.isArray(saved) ? PAYMENT_METHODS.filter((m) => saved.includes(m)) : [];
  return list.length > 0 ? list : [...PAYMENT_METHODS];
}
