import { roundSatang, type Satang } from './money';

export interface BuffetRules {
  /** Charged per started 15 minutes past due time, per head. */
  overtimeFeePer15Min?: Satang;
  /** Max items a table may order within one round. */
  maxItemsPerRound?: number;
  roundMinutes?: number;
  /** Minutes of grace before overtime applies. */
  graceMinutes?: number;
  /** Charged per started 100 g of leftover food that staff weigh at checkout. */
  leftoverFeePer100g?: Satang;
}

export interface BuffetPackage {
  id: string;
  name: string;
  priceAdult: Satang;
  priceChild?: Satang | null;
  /** Saturday and Sunday (null: the weekday price). */
  weekendPriceAdult?: Satang | null;
  weekendPriceChild?: Satang | null;
  durationMinutes?: number | null;
  includedItemIds: ReadonlySet<string>;
  rules: BuffetRules;
}

export interface Guests {
  adult: number;
  child: number;
}

export interface ChargeLine {
  description: string;
  qty: number;
  unitPrice: Satang;
}

const MIN = 60_000;

/** A branch's own prices for a package; empty fields follow the brand. */
export interface BuffetBranchPrices {
  priceAdult?: Satang | null;
  priceChild?: Satang | null;
  weekendPriceAdult?: Satang | null;
  weekendPriceChild?: Satang | null;
}

/**
 * Per-head prices for a party (mirrors app.buffet_head_prices):
 * weekday adult = branch ?? brand; weekday child = branch ?? brand ?? weekday adult;
 * weekend adult/child = branch weekend ?? brand weekend ?? the weekday price.
 */
export function buffetHeadPrices(
  pkg: Pick<BuffetPackage, 'priceAdult' | 'priceChild' | 'weekendPriceAdult' | 'weekendPriceChild'>,
  branch: BuffetBranchPrices | null | undefined,
  weekend: boolean,
): { adult: Satang; child: Satang } {
  const adult = branch?.priceAdult ?? pkg.priceAdult;
  const child = branch?.priceChild ?? pkg.priceChild ?? branch?.priceAdult ?? pkg.priceAdult;
  if (!weekend) return { adult, child };
  return {
    adult: branch?.weekendPriceAdult ?? pkg.weekendPriceAdult ?? adult,
    child: branch?.weekendPriceChild ?? pkg.weekendPriceChild ?? child,
  };
}

/** Saturday or Sunday where the branch is (mirrors app.is_weekend). */
export function isWeekend(at: Date, timeZone = 'Asia/Bangkok'): boolean {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(at);
  return day === 'Sat' || day === 'Sun';
}

/** Leftover charge: every started 100 g at the package's rate (null when none applies). */
export function leftoverCharge(rules: BuffetRules, grams: number): ChargeLine | null {
  const fee = rules.leftoverFeePer100g;
  if (!fee || grams <= 0) return null;
  return { description: `อาหารเหลือ ${grams} กรัม (ต่อ 100 กรัม)`, qty: Math.ceil(grams / 100), unitPrice: fee };
}

export const dueAt = (pkg: BuffetPackage, openedAt: Date): Date | null =>
  pkg.durationMinutes ? new Date(openedAt.getTime() + pkg.durationMinutes * MIN) : null;

export const isIncluded = (pkg: BuffetPackage, menuItemId: string): boolean => pkg.includedItemIds.has(menuItemId);

/** Per-head charges plus overtime. Items outside the package are billed separately as normal order items. */
export function buffetCharges(pkg: BuffetPackage, guests: Guests, openedAt: Date, closedAt: Date): ChargeLine[] {
  const lines: ChargeLine[] = [];
  if (guests.adult > 0) lines.push({ description: `${pkg.name} (ผู้ใหญ่)`, qty: guests.adult, unitPrice: pkg.priceAdult });
  if (guests.child > 0) {
    lines.push({ description: `${pkg.name} (เด็ก)`, qty: guests.child, unitPrice: pkg.priceChild ?? pkg.priceAdult });
  }
  const due = dueAt(pkg, openedAt);
  const fee = pkg.rules.overtimeFeePer15Min;
  if (due && fee) {
    const overMs = closedAt.getTime() - due.getTime() - (pkg.rules.graceMinutes ?? 0) * MIN;
    if (overMs > 0) {
      const blocks = Math.ceil(overMs / (15 * MIN));
      lines.push({
        description: `เกินเวลา ${blocks * 15} นาที`,
        qty: guests.adult + guests.child,
        unitPrice: roundSatang(fee * blocks),
      });
    }
  }
  return lines;
}

/**
 * How many more buffet dishes customers may order (by QR) in the current
 * round (mirrors app.buffet_round). Staff orders don't count.
 */
export function roundAllowance(
  pkg: BuffetPackage,
  openedAt: Date,
  now: Date,
  ordered: ReadonlyArray<{ at: Date; qty: number }>,
): { remaining: number; roundEndsAt: Date } | null {
  const { maxItemsPerRound: max, roundMinutes } = pkg.rules;
  if (!max || !roundMinutes) return null;
  const roundMs = roundMinutes * MIN;
  const idx = Math.floor((now.getTime() - openedAt.getTime()) / roundMs);
  const start = openedAt.getTime() + idx * roundMs;
  const used = ordered
    .filter((o) => o.at.getTime() >= start && o.at.getTime() < start + roundMs)
    .reduce((n, o) => n + o.qty, 0);
  return { remaining: Math.max(0, max - used), roundEndsAt: new Date(start + roundMs) };
}
