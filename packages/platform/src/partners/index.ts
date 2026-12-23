/** What a partner should look at first among the shops it looks after. Days are "YYYY-MM-DD" in Bangkok. */
export interface PartnerShopFacts {
  status: string;
  createdAt: string;
  ownerJoined: boolean;
  branches: number;
  branchQuota: number;
  /** The day of the last order; null before the first. */
  lastUsedOn: string | null;
  billing: { cycle: 'monthly' | 'yearly'; fee: number; dueOn: string } | null;
}

export type DueState = 'late' | 'soon' | 'later' | 'unset';
export type ShopFlag = 'owner' | 'quiet' | 'full';

export const SOON_DAYS = 7;
export const QUIET_DAYS = 7;

export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A stopped shop owes nothing new, so it is left out of rounds and totals. */
export const isRunning = (s: Pick<PartnerShopFacts, 'status'>): boolean => s.status !== 'suspended' && s.status !== 'closed';

export function dueState(s: PartnerShopFacts, today: string): DueState {
  if (!s.billing) return 'unset';
  const days = daysBetween(today, s.billing.dueOn);
  return days < 0 ? 'late' : days <= SOON_DAYS ? 'soon' : 'later';
}

export function shopFlags(s: PartnerShopFacts, today: string): ShopFlag[] {
  if (!isRunning(s)) return [];
  if (!s.ownerJoined) return ['owner'];
  const since = s.lastUsedOn ?? new Date(Date.parse(s.createdAt) + 7 * 3_600_000).toISOString().slice(0, 10);
  return [...(daysBetween(since, today) > QUIET_DAYS ? ['quiet' as const] : []), ...(s.branches >= s.branchQuota ? ['full' as const] : [])];
}

/** Totals over running shops, in baht. A yearly fee counts as a twelfth a month. */
export function partnerTotals(shops: readonly PartnerShopFacts[], today: string) {
  const running = shops.filter(isRunning);
  const billed = running.flatMap((s) => (s.billing ? [{ s, b: s.billing }] : []));
  const sum = (list: typeof billed) => list.reduce((n, x) => n + x.b.fee, 0);
  const late = billed.filter((x) => dueState(x.s, today) === 'late');
  const next = billed.filter((x) => { const d = daysBetween(today, x.b.dueOn); return d >= 0 && d <= 30; });
  return {
    running: running.length,
    branches: running.reduce((n, s) => n + s.branches, 0),
    monthly: Math.round(billed.reduce((n, x) => n + (x.b.cycle === 'yearly' ? x.b.fee / 12 : x.b.fee), 0) * 100) / 100,
    unset: running.length - billed.length,
    late: { shops: late.length, amount: sum(late) },
    next30: { shops: next.length, amount: sum(next) },
  };
}

/** Soonest round first (late ones on top), then shops without a round, then stopped shops. */
export function byDue<T extends PartnerShopFacts>(shops: readonly T[]): T[] {
  const key = (s: T) => (isRunning(s) ? (s.billing?.dueOn ?? '9998') : '9999');
  return [...shops].sort((a, b) => key(a).localeCompare(key(b)));
}
