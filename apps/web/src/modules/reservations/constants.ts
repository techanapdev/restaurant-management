/** Reservation values shared by server and client code (no zod here: client bundles stay small). */

/**
 * Version of the notice shown above the booking form (BOOKING_NOTICE). Bump it whenever the
 * wording changes; each online booking stores the version the customer agreed to.
 */
export const BOOKING_NOTICE_VERSION = "book-2026-12";

/** What the customer is told before booking, next to the consent box (PDPA s.23). */
export const BOOKING_NOTICE = [
  "ร้านใช้ชื่อและเบอร์โทรเพื่อยืนยันและติดต่อเรื่องการจองนี้เท่านั้น",
  "ลบชื่อ เบอร์ และหมายเหตุ 90 วันหลังวันที่จอง",
  "ดูหรือยกเลิกการจองได้จากลิงก์ที่ได้หลังจอง หรือแจ้งร้านเพื่อขอลบข้อมูล",
] as const;

export const RESERVATION_STATUSES = ["booked", "seated", "cancelled", "no_show"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  booked: "รอลูกค้า",
  seated: "มาแล้ว",
  cancelled: "ยกเลิก",
  no_show: "ไม่มา",
};

/** ISO weekday (1 = Monday) to a short Thai label. */
export const WEEKDAYS = [
  { value: 1, label: "จ." }, { value: 2, label: "อ." }, { value: 3, label: "พ." }, { value: 4, label: "พฤ." },
  { value: 5, label: "ศ." }, { value: 6, label: "ส." }, { value: 7, label: "อา." },
] as const;

export interface ReservationSettings {
  enabled: boolean;
  slotMinutes: 15 | 30 | 60;
  durationMinutes: number;
  /** "HH:MM", Bangkok time: first and last time a booking may start. */
  openTime: string;
  lastTime: string;
  days: number[];
  maxParty: number;
  minLeadMinutes: number;
  maxDaysAhead: number;
  graceMinutes: number;
  note: string | null;
}

export const DEFAULT_SETTINGS: ReservationSettings = {
  enabled: false, slotMinutes: 30, durationMinutes: 90, openTime: "11:00", lastTime: "20:00",
  days: [1, 2, 3, 4, 5, 6, 7], maxParty: 8, minLeadMinutes: 60, maxDaysAhead: 30, graceMinutes: 15, note: null,
};

const TZ = "Asia/Bangkok";

/** "YYYY-MM-DD" of an instant in Bangkok. */
export const bkkDate = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** A Bangkok wall-clock date and time as an ISO instant with offset. */
export const bkkInstant = (date: string, time: string) => `${date}T${time}:00+07:00`;

export const clock = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

export const longDate = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(new Date(iso));
