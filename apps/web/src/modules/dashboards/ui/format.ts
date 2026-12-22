import type { PaymentShare } from "../server/queries";

export const PAYMENT_LABEL: Record<PaymentShare["method"], string> = {
  cash: "เงินสด",
  promptpay: "พร้อมเพย์",
  card: "บัตร",
  transfer: "โอนเงิน",
  other: "อื่น ๆ",
};

const day = (iso: string) => new Date(`${iso}T00:00:00+07:00`);
/** "16 ธ.ค." for an axis. */
export const shortDay = (iso: string) => day(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
/** "อ. 16 ธ.ค." for a tooltip or table. */
export const longDay = (iso: string) =>
  day(iso).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Bangkok" });

/** Change against an earlier value, or null when there is nothing to compare with. */
export const change = (now: number, before: number) => (before > 0 ? (now - before) / before : null);
