import type { KitchenItem } from "../schema";

export interface KitchenTicket {
  orderId: string;
  table: string | null;
  channel: string;
  note: string | null;
  /** When the oldest item on the ticket was ordered. */
  since: string;
  pickup: KitchenItem["order"]["pickup"];
  items: KitchenItem[];
}

/** One card per order, oldest first; items keep their order within the card. */
export function groupTickets(items: readonly KitchenItem[]): KitchenTicket[] {
  const byOrder = new Map<string, KitchenTicket>();
  for (const item of items) {
    const t = byOrder.get(item.order.id) ?? {
      orderId: item.order.id,
      table: item.order.table,
      channel: item.order.channel,
      note: item.order.note,
      since: item.createdAt,
      pickup: item.order.pickup,
      items: [],
    };
    t.items.push(item);
    if (item.createdAt < t.since) t.since = item.createdAt;
    byOrder.set(item.order.id, t);
  }
  return [...byOrder.values()].sort((a, b) => a.since.localeCompare(b.since));
}
