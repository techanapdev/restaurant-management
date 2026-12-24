import { roundSatang, sum, type Satang } from './money';

export type StockLevel = 'untracked' | 'out' | 'low' | 'ok';

/** Amounts are in the ingredient's own unit; `onHand` is null until the branch counts or receives it once. */
export interface StockAmount {
  onHand: number | null;
  lowAt: number | null;
  /** Used by sales in the last 7 days. */
  used7: number;
}

export function stockLevel({ onHand, lowAt }: Pick<StockAmount, 'onHand' | 'lowAt'>): StockLevel {
  if (onHand === null) return 'untracked';
  if (onHand <= 0) return 'out';
  return lowAt !== null && onHand <= lowAt ? 'low' : 'ok';
}

/** Whole days left at last week's pace; null when nothing was used or nothing is known. */
export function daysLeft({ onHand, used7 }: Pick<StockAmount, 'onHand' | 'used7'>): number | null {
  if (onHand === null || used7 <= 0) return null;
  return Math.max(0, Math.floor(onHand / (used7 / 7)));
}

const URGENCY: Record<StockLevel, number> = { out: 0, low: 1, ok: 2, untracked: 3 };
/** What needs buying first, then by name. */
export const byUrgency = <T extends StockAmount & { name: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => URGENCY[stockLevel(a)] - URGENCY[stockLevel(b)] || a.name.localeCompare(b.name, 'th'));

/** What one dish's ingredients cost, or null while any of them has no known price. Unit costs are baht, to 4 decimals. */
export function recipeCost(lines: ReadonlyArray<{ qty: number; unitCost: number | null }>): Satang | null {
  if (lines.length === 0 || lines.some((l) => l.unitCost === null)) return null;
  return worth(lines.reduce((t, l) => t + units(l.qty, l.unitCost!), 0));
}

// Amounts have 3 decimals and unit costs 4: add up in whole numbers, so 9.825 baht does not become 9.82.
const units = (qty: number, unitCost: number): number => Math.round(qty * 1000) * Math.round(unitCost * 10_000);
const worth = (u: number): Satang => roundSatang(u / 100_000);

/** Food cost as a whole percentage of the price; null for a free dish. */
export const foodCostPercent = (cost: Satang, price: Satang): number | null => (price > 0 ? Math.round((cost / price) * 100) : null);

/** What the counted amounts are worth at the latest prices, leaving out what has no price or is below zero. */
export const stockValue = (items: ReadonlyArray<{ onHand: number | null; unitCost: number | null }>): Satang =>
  sum(items.map((i) => (i.onHand !== null && i.onHand > 0 && i.unitCost !== null ? worth(units(i.onHand, i.unitCost)) : 0)));
