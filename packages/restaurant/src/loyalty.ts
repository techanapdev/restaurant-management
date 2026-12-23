import type { Satang } from './money';

/**
 * Preset discounts and member points. The database is the authority
 * (app.preset_amount, redeem_points, bill_points_on_paid); these mirror it
 * so screens can show amounts before asking.
 */

export interface DiscountPreset {
  id: string;
  name: string;
  kind: 'percent' | 'amount';
  /** Percent (0–100] or baht in satang. */
  value: number;
}

/** What a preset takes off a subtotal: a percent rounds to the satang; an amount is capped at the subtotal. */
export function presetDiscount(subtotal: Satang, preset: Pick<DiscountPreset, 'kind' | 'value'>): Satang {
  if (subtotal <= 0) return 0;
  return preset.kind === 'percent' ? Math.round((subtotal * preset.value) / 100) : Math.min(preset.value, subtotal);
}

export interface LoyaltyProgram {
  /** Spend this much (bill total) for 1 point. */
  bahtPerPoint: Satang;
  /** What 1 point takes off a bill. */
  pointValue: Satang;
  /** Smallest redemption, in points. */
  minRedeem: number;
}

/** Points a paid bill earns, times what the member's level gives: whole points only. */
export const pointsEarned = (total: Satang, p: LoyaltyProgram, multiplier = 1): number =>
  // Hundredths, so 1.15 times is exact.
  total > 0 ? Math.floor((total * Math.round(multiplier * 100)) / (p.bahtPerPoint * 100)) : 0;

/** The discount for redeeming `points`. */
export const pointsValue = (points: number, p: LoyaltyProgram): Satang => points * p.pointValue;

/**
 * Most points usable on a bill: limited by the balance and by what is left
 * of the subtotal after other discounts. 0 when that is under the minimum.
 */
export function maxRedeemable(balance: number, room: Satang, p: LoyaltyProgram): number {
  const most = Math.min(balance, Math.floor(Math.max(0, room) / p.pointValue));
  return most >= p.minRedeem ? most : 0;
}

/**
 * Thai phone in the stored form (0XXXXXXXXX), or null if it isn't one.
 * Accepts spaces, dashes and +66.
 */
export function normalizeThaiPhone(input: string): string | null {
  let d = input.replace(/\D/g, '');
  if (/^66[1-9]\d{7,8}$/.test(d)) d = `0${d.slice(2)}`;
  return /^0\d{8,9}$/.test(d) ? d : null;
}

/** 0812345678 → 081-234-5678 (display only). */
export function formatThaiPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}` : phone;
}
