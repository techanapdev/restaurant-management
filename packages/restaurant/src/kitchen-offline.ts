import { ITEM_TRANSITIONS, routeTickets, type ItemStatus, type KitchenStation, type Ticket, type TicketItem } from './kitchen';

/** A status change made on a kitchen screen, not yet confirmed by the server. */
export interface Bump {
  itemId: string;
  status: ItemStatus;
}

/** The list as the kitchen left it: changes not sent yet on top of what the server last said. */
export function applyBumps<T extends { id: string; status: ItemStatus }>(items: readonly T[], bumps: readonly Bump[]): T[] {
  return items.flatMap((item) => {
    let status: ItemStatus = item.status;
    for (const b of bumps) {
      if (b.itemId === item.id && ITEM_TRANSITIONS[status].includes(b.status)) status = b.status;
    }
    if (status === 'served' || status === 'voided') return [];
    return [status === item.status ? item : { ...item, status }];
  });
}

/**
 * Send waiting changes in the order they were made. Stops when there is no
 * answer (they stay queued); a refused one is dropped, since someone else
 * already moved or voided that item. Returns the refusals' messages.
 */
export async function sendBumps(
  queue: { peek: () => Bump | undefined; shift: () => void },
  send: (b: Bump) => Promise<void>,
  statusOf: (err: unknown) => number | null,
): Promise<{ done: boolean; refused: string[] }> {
  const refused: string[] = [];
  for (let next = queue.peek(); next; next = queue.peek()) {
    try {
      await send(next);
    } catch (err) {
      const status = statusOf(err);
      if (status === null || status === 401 || status === 408 || status === 429 || status >= 500) return { done: false, refused };
      refused.push(err instanceof Error ? err.message : String(err));
    }
    queue.shift();
  }
  return { done: true, refused };
}

/**
 * Slips for an order the kitchen can't get from the server: every station,
 * also the ones that normally only have a screen. `printed` leaves out the
 * stations whose slip the POS has printed already.
 */
export function slipsWithoutServer(items: readonly TicketItem[], stations: readonly KitchenStation[], printed = false): Ticket[] {
  if (stations.length === 0) return [];
  const { screen, print } = routeTickets(items, stations);
  const screenOnly = screen.filter((t) => t.station.output === 'screen');
  return printed ? screenOnly : [...print, ...screenOnly];
}
