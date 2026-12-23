/** Features a plan may leave out. Mirrors app.plan_features() (a test checks); everything else is in every plan. */
export const PLAN_FEATURES = [
  { key: 'online_booking', label: 'จองโต๊ะออนไลน์' },
  { key: 'promotions', label: 'โปรโมชันและคูปอง' },
  { key: 'line', label: 'สมาชิกและสรุปปิดยอดใน LINE' },
  { key: 'history', label: 'ประวัติการแก้ไข' },
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number]['key'];
export type PlanFeatures = Record<PlanFeature, boolean>;

/** As stored: only what is switched off (or on) is mentioned; the rest is included. */
export const planFeatures = (stored: unknown): PlanFeatures => {
  const s = (stored ?? {}) as Partial<PlanFeatures>;
  return Object.fromEntries(PLAN_FEATURES.map(({ key }) => [key, s[key] ?? true])) as PlanFeatures;
};

/** What a plan gives and costs. Prices are per payment; null = that cycle is not offered. */
export interface PlanTerms {
  branches: number;
  monthly: number | null;
  yearly: number | null;
  features: PlanFeatures;
}

export type TermChange =
  | { kind: 'price'; from: number | null; to: number | null }
  | { kind: 'branches'; from: number; to: number }
  | { kind: 'feature'; label: string; on: boolean };

/** What will be different from the next payment on, for a shop paying on this cycle. */
export function termChanges(now: PlanTerms, next: PlanTerms, cycle: 'monthly' | 'yearly'): TermChange[] {
  const out: TermChange[] = [];
  if (now[cycle] !== next[cycle]) out.push({ kind: 'price', from: now[cycle], to: next[cycle] });
  if (now.branches !== next.branches) out.push({ kind: 'branches', from: now.branches, to: next.branches });
  for (const { key, label } of PLAN_FEATURES) {
    if (now.features[key] !== next.features[key]) out.push({ kind: 'feature', label, on: next.features[key] });
  }
  return out;
}

/** Months free when paying yearly, if the yearly price is a whole number of months less. */
export function monthsSaved(monthly: number | null, yearly: number | null): number {
  if (!monthly || !yearly) return 0;
  const months = 12 - yearly / monthly;
  return Number.isInteger(months) && months > 0 ? months : 0;
}
