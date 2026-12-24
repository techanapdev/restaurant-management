/** Shift plans and hours: weeks, how a shift went, and labour against sales. */

export interface PlannedShift {
  id: string;
  userId: string;
  /** The day it starts, in shop time (YYYY-MM-DD). */
  day: string;
  startsAt: string;
  endsAt: string;
  breakMinutes: number;
  note: string;
}
export interface TimeEntry {
  id: string;
  userId: string;
  shiftId: string | null;
  day: string;
  clockIn: string;
  clockOut: string | null;
  breakMinutes: number;
  /** Paid minutes, breaks taken off. */
  minutes: number;
  /** Clocked in and never out: no hours until someone puts the time in. */
  missedOut: boolean;
  editReason: string | null;
  editedBy: string | null;
}

const DAY = 86_400_000;
/** Minutes after the start that still count as on time. */
export const LATE_AFTER = 5;

export const addDaysTo = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDaysTo(day, -((weekday + 6) % 7));
}
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDaysTo(monday, i));

/** A day and time at the shop as an instant (Thailand has no daylight saving). An end at or before the start is the next day. */
export const shopInstant = (day: string, time: string) => new Date(`${day}T${time}:00+07:00`).toISOString();
export const shopSpan = (day: string, from: string, to: string) => ({ from: shopInstant(day, from), to: shopInstant(to <= from ? addDaysTo(day, 1) : day, to) });
/** "HH:MM" at the shop, for time inputs. */
export const shopTime = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(11, 16);

export type Attendance =
  | { state: 'planned' | 'waiting' | 'absent' | 'missed' }
  | { state: 'working' | 'done'; late: number };

/** How a planned shift went, from the hours tied to it. */
export function attendance(shift: PlannedShift, entries: readonly TimeEntry[], now: number): Attendance {
  const own = entries.filter((e) => e.shiftId === shift.id).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  const start = Date.parse(shift.startsAt);
  if (own.length === 0) {
    if (now < start + LATE_AFTER * 60_000) return { state: 'planned' };
    return { state: now < Date.parse(shift.endsAt) ? 'waiting' : 'absent' };
  }
  if (own.some((e) => e.missedOut)) return { state: 'missed' };
  const minutes = Math.floor((Date.parse(own[0]!.clockIn) - start) / 60_000);
  return { state: own.some((e) => e.clockOut === null) ? 'working' : 'done', late: minutes > LATE_AFTER ? minutes : 0 };
}

export const plannedMinutes = (shifts: readonly PlannedShift[]) =>
  shifts.reduce((sum, s) => sum + (Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 60_000 - s.breakMinutes, 0);

/** "7 ชม. 30 น." */
export function hoursText(minutes: number): string {
  const m = Math.floor(Math.max(0, minutes));
  const h = Math.floor(m / 60);
  return [h > 0 || m === 0 ? `${h} ชม.` : '', m % 60 > 0 ? `${m % 60} น.` : ''].filter(Boolean).join(' ');
}

/** Labour as % of sales, one decimal; null without sales. */
export const labourPercent = (cost: number, sales: number) => (sales > 0 ? Math.round((cost / sales) * 1000) / 10 : null);

export type WageKind = 'hourly' | 'daily' | 'monthly';
export const WAGE_KIND_TH: Record<WageKind, string> = { hourly: 'รายชั่วโมง', daily: 'รายวัน', monthly: 'รายเดือน' };
export const WAGE_UNIT_TH: Record<WageKind, string> = { hourly: 'ชม.', daily: 'วัน', monthly: 'เดือน' };
