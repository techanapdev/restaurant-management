import type { Cart } from './cart';
import type { SyncOrder } from './offline';

/** today: back by itself on the next business day; until_back: until someone brings it back. */
export type StockState = 'available' | 'today' | 'until_back';

/** Names of the dishes in the cart that have sold out since they were added (each once). */
export const soldOutInCart = (cart: Pick<Cart, 'lines'>, soldOut: ReadonlySet<string>): string[] => [
  ...new Set(cart.lines.filter((l) => soldOut.has(l.menuItemId)).map((l) => l.name)),
];

/**
 * A refused order without the given lines, ready to send again under the same id (the server
 * never stored it). Null when nothing is left to send.
 */
export function withoutLines(order: SyncOrder, lineIds: ReadonlySet<string>): SyncOrder | null {
  const items = order.items.filter((i) => !lineIds.has(i.id));
  return items.length === 0 ? null : { ...order, items };
}

/** The menu for the sold-out screen: matching the search and category, sold-out dishes first, menu order otherwise. */
export function stockList<T extends { name: string; categoryId: string | null; state: StockState }>(
  items: readonly T[],
  filter: { search: string; categoryId: string | null },
): T[] {
  const wanted = filter.search.trim().toLowerCase();
  const matches = items.filter(
    (i) => (filter.categoryId === null || i.categoryId === filter.categoryId) && i.name.toLowerCase().includes(wanted),
  );
  return [...matches.filter((i) => i.state !== 'available'), ...matches.filter((i) => i.state === 'available')];
}
