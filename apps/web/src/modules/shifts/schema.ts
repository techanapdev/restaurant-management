import type { PlannedShift, TimeEntry, WageKind } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";

export const BranchParams = z.object({ branchId: Id });
export const ShiftParams = BranchParams.extend({ shiftId: Id });
export const EntryParams = BranchParams.extend({ entryId: Id });

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาไม่ถูกต้อง");
const Break = z.number().int().min(0).max(240);

/** `week` is its Monday. */
export const WeekQuery = z.object({ week: z.iso.date() });
export const ShiftBody = z.object({ userId: Id, day: z.iso.date(), from: Time, to: Time, breakMinutes: Break, note: z.string().trim().max(200).default("") });
export type ShiftBody = z.input<typeof ShiftBody>;

/** An end at or before the start is the next day. */
export const EntryBody = z.object({
  day: z.iso.date(), from: Time, to: Time, breakMinutes: Break, reason: z.string().trim().min(3, "ใส่เหตุผลอย่างน้อย 3 ตัวอักษร").max(200),
});
export type EntryBody = z.input<typeof EntryBody>;
export const NewEntryBody = EntryBody.extend({ userId: Id });
export const VoidEntryBody = EntryBody.pick({ reason: true });

/** `rate` null takes back the wage that starts on `from`. */
export const WageBody = z.object({ userId: Id, kind: z.enum(["hourly", "daily", "monthly"]), rate: z.number().positive().max(1_000_000).multipleOf(0.01).nullable(), from: z.iso.date() });
export type WageBody = z.input<typeof WageBody>;

export const DaysQuery = z.object({ from: z.iso.date(), to: z.iso.date() });
export type DaysQuery = z.infer<typeof DaysQuery>;

export interface ShiftStaff {
  userId: string;
  name: string;
  roleName: string | null;
  /** False for yourself and people of your own rank: their hours are corrected by someone above. */
  editable: boolean;
}
export interface ShiftWeek {
  staff: ShiftStaff[];
  shifts: PlannedShift[];
  entries: TimeEntry[];
}

export interface LabourDay {
  day: string;
  minutes: number;
  cost: number;
  /** Paid bills before VAT. */
  sales: number;
  /** False when someone who worked has no wage set. */
  known: boolean;
}
export interface LabourPerson {
  userId: string;
  name: string;
  minutes: number;
  days: number;
  known: boolean;
  /** Whether the viewer may see and set this person's wage. */
  visible: boolean;
  cost: number | null;
  wage: { kind: WageKind; rate: number; from: string } | null;
}
export interface Labour {
  days: LabourDay[];
  people: LabourPerson[];
}

export interface ComingShift {
  id: string;
  branch: string;
  startsAt: string;
  endsAt: string;
  breakMinutes: number;
  note: string;
}
export interface ClockResult {
  status: "in" | "out";
  clockIn: string;
  clockOut: string | null;
  minutes: number;
  /** The time before this one was never clocked out. */
  missed: boolean;
  shifts: ComingShift[];
}
export interface MyWork {
  /** Works at a branch; owners and brand managers have no hours. */
  staff: boolean;
  shifts: ComingShift[];
  entries: Array<{ id: string; branch: string; clockIn: string; clockOut: string | null; minutes: number; missedOut: boolean; edited: boolean }>;
}
