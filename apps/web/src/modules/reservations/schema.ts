import { z } from "zod";
import { BranchParams, Id } from "@/lib/schemas";

export {
  BOOKING_NOTICE, BOOKING_NOTICE_VERSION, DEFAULT_SETTINGS, RESERVATION_STATUSES, STATUS_LABEL, WEEKDAYS,
  type ReservationSettings, type ReservationStatus,
} from "./constants";
import type { ReservationSettings, ReservationStatus } from "./constants";

export { BranchParams };
export const TokenParams = z.object({ token: Id });
export const ReservationParams = z.object({ reservationId: Id });

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "วันที่ไม่ถูกต้อง");
const Instant = z.iso.datetime({ offset: true });
const Phone = z.string().trim().transform((s) => s.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^(0|\+66)[0-9]{8,9}$/, "เบอร์โทรไม่ถูกต้อง"));
const Name = z.string().trim().min(1, "กรอกชื่อผู้จอง").max(100, "ชื่อยาวเกินไป");
const Note = z.string().trim().max(300, "ไม่เกิน 300 ตัวอักษร");

export const AvailabilityQuery = z.object({ date: Day, party: z.coerce.number().int().min(1).max(50) });

/** Body of POST /api/v1/book/:branchId. `website` is a honeypot: people never see or fill it. */
export const OnlineBookingBody = z.object({
  startsAt: Instant,
  party: z.number().int().min(1, "อย่างน้อย 1 คน").max(50),
  areaId: Id.nullish(),
  name: Name,
  phone: Phone,
  note: Note.optional(),
  consent: z.literal(true, { error: "ต้องยอมรับก่อนจอง" }),
  website: z.string().max(200).optional(),
});
export type OnlineBookingBody = z.input<typeof OnlineBookingBody>;

export const StaffBookingBody = z.object({
  startsAt: Instant,
  party: z.number().int().min(1, "อย่างน้อย 1 คน").max(100),
  name: Name,
  phone: z.union([z.literal(""), Phone]).optional(),
  tableIds: z.array(Id).max(12).optional(),
  minutes: z.number().int().min(15).max(720).optional(),
  note: Note.optional(),
});
export type StaffBookingBody = z.input<typeof StaffBookingBody>;

export const ListQuery = z.object({ date: Day });
export const FreeTablesQuery = z.object({ startsAt: Instant, minutes: z.coerce.number().int().min(15).max(720).optional() });
export const StatusBody = z.object({ status: z.enum(["cancelled", "no_show"]) });
export type StatusBody = z.infer<typeof StatusBody>;

const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาไม่ถูกต้อง");
export const SettingsBody = z.object({
  enabled: z.boolean(),
  slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
  durationMinutes: z.number().int().min(30).max(360),
  openTime: Hhmm,
  lastTime: Hhmm,
  days: z.array(z.number().int().min(1).max(7)).min(1, "เลือกอย่างน้อย 1 วัน").max(7),
  maxParty: z.number().int().min(1).max(50),
  minLeadMinutes: z.number().int().min(0).max(2880),
  maxDaysAhead: z.number().int().min(1).max(180),
  graceMinutes: z.number().int().min(0).max(120),
  note: z.string().trim().max(300).nullable(),
}).refine((s) => s.lastTime >= s.openTime, { message: "รอบสุดท้ายต้องไม่ก่อนรอบแรก", path: ["lastTime"] });
export type SettingsBody = z.infer<typeof SettingsBody>;

/** Where a booking page is: the branch, and its shop's name and pictures. */
export interface BookingPlace { branchName: string; shopName: string; logoUrl: string | null; coverUrl: string | null }

export interface Availability {
  branchName: string;
  enabled: boolean;
  today: string;
  settings: Pick<ReservationSettings, "slotMinutes" | "durationMinutes" | "maxParty" | "minLeadMinutes" | "maxDaysAhead" | "days" | "note">;
  areas: { id: string; name: string }[];
  slots: { time: string; startsAt: string; areaIds: string[] }[];
}

export interface BookingDetails {
  branchName: string;
  startsAt: string;
  party: number;
  status: ReservationStatus;
  name: string | null;
  area: string | null;
  canCancel: boolean;
}

export interface Reservation {
  id: string;
  party: number;
  startsAt: string;
  endsAt: string;
  status: ReservationStatus;
  source: "online" | "staff";
  name: string | null;
  phone: string | null;
  note: string | null;
  area: string | null;
  sessionId: string | null;
  tables: { id: string; label: string }[];
}

export interface DayReservations { graceMinutes: number; durationMinutes: number; reservations: Reservation[] }

export interface FreeTable { id: string; label: string; seats: number; areaId: string | null }

export interface ReservationsPage { branchName: string; settings: ReservationSettings; upcoming: Reservation[] }
