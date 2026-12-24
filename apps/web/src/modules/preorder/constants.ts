/** Ordering-ahead values shared by server and client code (no zod here: client bundles stay small). */

export type PreorderMode = "pickup" | "delivery";
export const MODE_LABEL: Record<PreorderMode, string> = { pickup: "รับที่ร้าน", delivery: "ให้ร้านไปส่ง" };

/** Bump whenever PREORDER_NOTICE changes; each order stores the version its customer agreed to. */
export const PREORDER_NOTICE_VERSION = "preorder-2026-12";

/** What the customer is told before ordering, next to the consent box (PDPA s.23). */
export const PREORDER_NOTICE = [
  "ร้านใช้ชื่อ เบอร์โทร และที่อยู่ (ถ้าให้ไปส่ง) เพื่อทำและส่งออร์เดอร์นี้เท่านั้น",
  "ลบชื่อ เบอร์ ที่อยู่ และหมายเหตุ 90 วันหลังวันที่รับอาหาร",
  "ดูหรือยกเลิกออร์เดอร์ได้จากลิงก์ที่ได้หลังสั่ง หรือแจ้งร้านเพื่อขอลบข้อมูล",
] as const;

/** missed: nobody answered in time. ready: every dish is done. done: handed over or paid. */
export type PreorderState = "waiting" | "accepted" | "kitchen" | "ready" | "done" | "refused" | "cancelled" | "missed";

export interface PreorderSettings {
  pickup: boolean;
  delivery: boolean;
  /** "HH:MM" in the shop's time: first and last time offered. */
  openTime: string;
  lastTime: string;
  /** ISO weekdays, 1 = Monday. */
  days: number[];
  slotMinutes: 10 | 15 | 30 | 60;
  leadMinutes: number;
  maxDaysAhead: number;
  maxPerSlot: number | null;
  /** Baht. */
  deliveryFee: number;
  deliveryMin: number;
  deliveryArea: string | null;
  note: string | null;
}

export const DEFAULT_SETTINGS: PreorderSettings = {
  pickup: false, delivery: false, openTime: "10:00", lastTime: "20:00", days: [1, 2, 3, 4, 5, 6, 7], slotMinutes: 15,
  leadMinutes: 30, maxDaysAhead: 1, maxPerSlot: null, deliveryFee: 0, deliveryMin: 0, deliveryArea: null, note: null,
};

const TZ = "Asia/Bangkok";
/** "YYYY-MM-DD" of an instant in Bangkok. */
export const dayOf = (iso: string | number) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
export const clock = (iso: string) => new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

/** "วันนี้", "พรุ่งนี้" or "พ. 25 ธ.ค.". */
export function dayLabel(iso: string, now: number): string {
  const day = dayOf(iso);
  if (day === dayOf(now)) return "วันนี้";
  if (day === dayOf(now + 86_400_000)) return "พรุ่งนี้";
  return new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).format(new Date(iso));
}
