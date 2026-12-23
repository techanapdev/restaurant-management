// Subscription billing for tenants (we bill the shop; shop revenue never passes through us).

export * from './forecast';
export * from './omise';

export type BillingCycle = 'monthly' | 'yearly';

export interface Plan {
  key: string;
  name: string;
  branchQuota: number;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
}

/** Direct sign-ups pay monthly; partner-sold tenants pay yearly up front. */
export const cycleFor = (soldByPartner: boolean): BillingCycle => (soldByPartner ? 'yearly' : 'monthly');

/** Days a shop keeps working after its paid month ends. Mirrors app.payment_grace(). */
export const PAYMENT_GRACE_DAYS = 7;
/** A full refund may be asked for this many days after the first paid charge. */
export const FIRST_PAYMENT_REFUND_DAYS = 7;

const DAY = 86_400_000;

export type PaidState =
  /** Nothing to say: never paid through the system, or paid well ahead. */
  | { kind: 'ok' }
  | { kind: 'due_soon'; daysLeft: number }
  /** The month ended; the shop still works for `daysLeft` more days. */
  | { kind: 'grace'; daysLeft: number }
  | { kind: 'locked' };

/** Where a paying shop stands. The database enforces the lock; this words the notice. */
export function paidState(paidUntil: string | null, now: number): PaidState {
  if (!paidUntil) return { kind: 'ok' };
  const end = Date.parse(paidUntil);
  const lock = end + PAYMENT_GRACE_DAYS * DAY;
  if (now >= lock) return { kind: 'locked' };
  if (now >= end) return { kind: 'grace', daysLeft: Math.ceil((lock - now) / DAY) };
  const daysLeft = Math.ceil((end - now) / DAY);
  return daysLeft <= 3 ? { kind: 'due_soon', daysLeft } : { kind: 'ok' };
}

export const REFUND_WINDOW_DAYS = 30;

/** Partner commission is paid after the refund window closes (proposal, see architecture doc §12). */
export function commissionPayableAt(goLiveAt: Date): Date {
  return new Date(goLiveAt.getTime() + REFUND_WINDOW_DAYS * 86_400_000);
}

export const effectiveBranchQuota = (plan: Plan, override?: number | null) => override ?? plan.branchQuota;
