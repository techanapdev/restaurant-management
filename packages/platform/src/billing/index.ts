// Subscription billing for tenants (we bill the shop; shop revenue never passes through us).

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

export const REFUND_WINDOW_DAYS = 30;

/** Partner commission is paid after the refund window closes (proposal, see architecture doc §12). */
export function commissionPayableAt(goLiveAt: Date): Date {
  return new Date(goLiveAt.getTime() + REFUND_WINDOW_DAYS * 86_400_000);
}

export const effectiveBranchQuota = (plan: Plan, override?: number | null) => override ?? plan.branchQuota;
