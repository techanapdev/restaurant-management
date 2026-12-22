import { roundSatang, type Satang } from './money';

export interface BuffetRules {
  /** Charged per started 15 minutes past due time, per head. */
  overtimeFeePer15Min?: Satang;
  /** Max items a table may order within one round. */
  maxItemsPerRound?: number;
  roundMinutes?: number;
  /** Minutes of grace before overtime applies. */
  graceMinutes?: number;
}

export interface BuffetPackage {
  id: string;
  name: string;
  priceAdult: Satang;
  priceChild?: Satang | null;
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

/** How many more items the table may order in the current round. */
export function roundAllowance(
  pkg: BuffetPackage,
  openedAt: Date,
  now: Date,
  orderedAt: readonly Date[],
): { remaining: number; roundEndsAt: Date } | null {
  const { maxItemsPerRound: max, roundMinutes } = pkg.rules;
  if (!max || !roundMinutes) return null;
  const roundMs = roundMinutes * MIN;
  const idx = Math.floor((now.getTime() - openedAt.getTime()) / roundMs);
  const start = openedAt.getTime() + idx * roundMs;
  const used = orderedAt.filter((d) => d.getTime() >= start && d.getTime() < start + roundMs).length;
  return { remaining: Math.max(0, max - used), roundEndsAt: new Date(start + roundMs) };
}
