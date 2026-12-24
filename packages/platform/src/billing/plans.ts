/**
 * Features a plan may leave out. Mirrors app.plan_features() (a test checks); everything else is in every plan.
 * An `addon` is sold separately: plans start without it, and price lists mention it only where it is included.
 */
export const PLAN_FEATURES = [
  { key: 'online_booking', label: 'จองโต๊ะออนไลน์', addon: false },
  { key: 'promotions', label: 'โปรโมชันและคูปอง', addon: false },
  { key: 'line', label: 'สมาชิกและสรุปปิดยอดใน LINE', addon: false },
  { key: 'history', label: 'ประวัติการแก้ไข', addon: false },
  { key: 'stock', label: 'สต็อกและสูตรวัตถุดิบ', addon: true },
  { key: 'delivery_apps', label: 'ออร์เดอร์จากแอปเดลิเวอรี', addon: true },
  { key: 'accounting', label: 'ไฟล์ส่งบัญชี', addon: true },
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number]['key'];
export type PlanFeatures = Record<PlanFeature, boolean>;

type AddonKey = Extract<(typeof PLAN_FEATURES)[number], { addon: true }>['key'];
/**
 * Baht per branch per month for each add-on, and for all of them together. A price list only: our team switches
 * an add-on on for a shop and agrees the shop's price with it (`/admin/shops/<id>`); nothing charges these by itself.
 */
export const ADDON_PRICES: Record<AddonKey, number> = { stock: 390, accounting: 190, delivery_apps: 99 };
export const ADDON_BUNDLE_PRICE = 490;
/** Paying for a year costs ten months, as with the plans. */
const YEAR_IN_MONTHS = 10;
export const addonYearly = (monthly: number) => monthly * YEAR_IN_MONTHS;
export const ADDONS = PLAN_FEATURES.flatMap((f) => (f.addon ? [{ key: f.key, label: f.label, price: ADDON_PRICES[f.key] }] : []));

/** As stored: only what is switched off (or on) is mentioned; the rest is included. */
export const planFeatures = (stored: unknown): PlanFeatures => {
  const s = (stored ?? {}) as Partial<PlanFeatures>;
  return Object.fromEntries(PLAN_FEATURES.map(({ key }) => [key, s[key] ?? true])) as PlanFeatures;
};

/** What to list for a plan: every ordinary feature, and the add-ons it includes. */
export const listedFeatures = (features: PlanFeatures) => PLAN_FEATURES.filter((f) => !f.addon || features[f.key]);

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
