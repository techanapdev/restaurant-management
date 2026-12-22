export type StationOutput = 'screen' | 'printer' | 'both';

export type ItemStatus = 'pending' | 'sent' | 'preparing' | 'ready' | 'served' | 'voided';

/** Kitchen lifecycle. Mirrors app.check_order_item_void() in migration 0005. */
export const ITEM_TRANSITIONS: Readonly<Record<ItemStatus, readonly ItemStatus[]>> = {
  pending: ['sent', 'preparing', 'voided'],
  sent: ['preparing', 'ready', 'voided'],
  preparing: ['ready', 'voided'],
  ready: ['served', 'preparing', 'voided'],
  served: [],
  voided: [],
};

export const canTransition = (from: ItemStatus, to: ItemStatus): boolean => ITEM_TRANSITIONS[from].includes(to);

/** The one-tap "bump" a kitchen screen offers for an item. */
export function nextKitchenStatus(status: ItemStatus): ItemStatus | null {
  switch (status) {
    case 'pending':
    case 'sent':
      return 'preparing';
    case 'preparing':
      return 'ready';
    case 'ready':
      return 'served';
    default:
      return null;
  }
}

export interface KitchenStation {
  key: string;
  name: string;
  output: StationOutput;
}

export interface TicketItem {
  id: string;
  name: string;
  qty: number;
  stationKey: string | null;
  note?: string | null;
}

export interface Ticket {
  station: KitchenStation;
  items: TicketItem[];
}

/**
 * Group items by station and decide where each group goes. Items whose station
 * is unknown fall back to `fallbackKey` (or the first station) so nothing is lost.
 * Printer tickets are printed straight from the POS (works offline);
 * screen tickets arrive via Supabase Realtime.
 */
export function routeTickets(
  items: readonly TicketItem[],
  stations: readonly KitchenStation[],
  fallbackKey?: string,
): { screen: Ticket[]; print: Ticket[] } {
  if (stations.length === 0) throw new Error('branch has no kitchen stations');
  const byKey = new Map(stations.map((s) => [s.key, s]));
  const fallback = (fallbackKey && byKey.get(fallbackKey)) || stations[0]!;
  const groups = new Map<KitchenStation, TicketItem[]>();
  for (const item of items) {
    const st = (item.stationKey && byKey.get(item.stationKey)) || fallback;
    groups.set(st, [...(groups.get(st) ?? []), item]);
  }
  const screen: Ticket[] = [];
  const print: Ticket[] = [];
  for (const [station, its] of groups) {
    const t = { station, items: its };
    if (station.output !== 'printer') screen.push(t);
    if (station.output !== 'screen') print.push(t);
  }
  return { screen, print };
}
