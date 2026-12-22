import type { Satang } from './money';

/** Split an amount into n parts that add up exactly; earlier parts take the leftover satang. */
export function splitEvenly(total: Satang, parts: number): Satang[] {
  if (!Number.isInteger(parts) || parts < 1) throw new Error('parts must be a positive integer');
  const base = Math.trunc(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

export interface ItemAllocation {
  orderItemId: string;
  billId: string;
  qty: number;
}

/**
 * Check a split-by-items plan: no order item may be allocated beyond its qty.
 * Fractions are allowed (e.g. one dish shared across 3 bills = 1/3 each).
 * Returns the items still unallocated (qty remaining > 0).
 */
export function checkAllocation(
  items: ReadonlyArray<{ id: string; qty: number }>,
  allocations: readonly ItemAllocation[],
): { overAllocated: string[]; unallocated: Array<{ id: string; remaining: number }> } {
  const used = new Map<string, number>();
  for (const a of allocations) {
    if (a.qty <= 0) throw new Error('allocation qty must be positive');
    used.set(a.orderItemId, (used.get(a.orderItemId) ?? 0) + a.qty);
  }
  const eps = 1e-9;
  const overAllocated: string[] = [];
  const unallocated: Array<{ id: string; remaining: number }> = [];
  for (const it of items) {
    const remaining = it.qty - (used.get(it.id) ?? 0);
    if (remaining < -eps) overAllocated.push(it.id);
    else if (remaining > eps) unallocated.push({ id: it.id, remaining });
  }
  return { overAllocated, unallocated };
}
