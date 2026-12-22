/**
 * Staff moves and loans between branches. The database
 * (public.request_staff_transfer / decide_staff_transfer) has the final say;
 * these mirror its date rules for instant form feedback and sort requests
 * into the screen's tabs.
 */
export type TransferKind = 'permanent' | 'loan';
export type TransferStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** A loan lasts at most this many days (first and last day included). */
export const LOAN_MAX_DAYS = 60;
/** A loan may be asked for at most this many days ahead. */
export const LOAN_MAX_LEAD_DAYS = 90;

/** Whole days from `a` to `b` (ISO dates, yyyy-mm-dd). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** `date` plus `days`, as an ISO date. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Today's date in a time zone (shops are in Asia/Bangkok). */
export function todayIn(timeZone = 'Asia/Bangkok', now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Why loan dates can't be used (Thai, as the database says it), or null. */
export function loanDatesProblem(startsOn: string, endsOn: string, today: string): string | null {
  if (!ISO_DATE.test(startsOn) || !ISO_DATE.test(endsOn)) return 'ระบุวันเริ่มและวันสุดท้ายของการยืมตัว';
  if (startsOn < today) return 'วันเริ่มต้องเป็นวันนี้หรือหลังจากนี้';
  if (endsOn < startsOn) return 'วันสุดท้ายต้องไม่ก่อนวันเริ่ม';
  if (daysBetween(startsOn, endsOn) >= LOAN_MAX_DAYS) return `ยืมตัวได้ครั้งละไม่เกิน ${LOAN_MAX_DAYS} วัน`;
  if (daysBetween(today, startsOn) > LOAN_MAX_LEAD_DAYS) return `ขอล่วงหน้าได้ไม่เกิน ${LOAN_MAX_LEAD_DAYS} วัน`;
  return null;
}

export type TransferTab = 'incoming' | 'outgoing' | 'history';

/** Pending requests I decide are incoming; other pending ones are outgoing; the rest is history. */
export function transferTab(req: { status: TransferStatus; canDecide: boolean }): TransferTab {
  if (req.status !== 'pending') return 'history';
  return req.canDecide ? 'incoming' : 'outgoing';
}

export type LoanPhase = 'upcoming' | 'active' | 'ended';

/** Where an approved loan is relative to today (dates inclusive). */
export function loanPhase(startsOn: string, endsOn: string, today: string): LoanPhase {
  if (today < startsOn) return 'upcoming';
  if (today > endsOn) return 'ended';
  return 'active';
}

export const TRANSFER_KIND_TH: Record<TransferKind, string> = { permanent: 'ย้ายสาขา', loan: 'ยืมตัว' };
export const TRANSFER_STATUS_TH: Record<TransferStatus, string> = {
  pending: 'รออนุมัติ',
  approved: 'อนุมัติแล้ว',
  rejected: 'ไม่อนุมัติ',
  cancelled: 'ยกเลิกแล้ว',
};
