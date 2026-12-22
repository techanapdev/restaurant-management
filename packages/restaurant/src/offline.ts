import type { Satang } from './money';

export type OrderChannel = 'dine_in' | 'takeaway' | 'qr' | 'line' | 'delivery';

/** Shape accepted by the `sync_orders` RPC (one element of p_batch). */
export interface SyncOrder {
  order: {
    id: string;
    tenant_id: string;
    branch_id: string;
    session_id?: string | null;
    channel: OrderChannel;
    pay_timing?: 'before' | 'after';
    device_id?: string;
    note?: string | null;
    client_created_at: string;
  };
  items: Array<{
    id: string;
    menu_item_id?: string | null;
    name: string;
    qty: number;
    /** baht with 2 decimals, as stored in Postgres numeric(12,2) */
    unit_price: number;
    buffet_included?: boolean;
    station_key?: string | null;
    note?: string | null;
    modifiers?: unknown[];
  }>;
}

export const satangToNumeric = (s: Satang): number => s / 100;

/** Device-side storage for orders not yet acknowledged by the server (IndexedDB in the PWA). */
export interface OrderQueueStore {
  put(entry: SyncOrder): Promise<void>;
  pending(limit: number): Promise<SyncOrder[]>;
  remove(orderIds: readonly string[]): Promise<void>;
}

export type SendBatch = (batch: SyncOrder[]) => Promise<Array<{ order_id: string }>>;

/**
 * Push queued orders until the queue is empty or sending fails. The server
 * skips orders it already has, so a batch that timed out after being stored
 * is safe to resend. Returns how many orders were acknowledged.
 */
export async function flushQueue(store: OrderQueueStore, send: SendBatch, batchSize = 20): Promise<number> {
  let acked = 0;
  for (;;) {
    const batch = await store.pending(batchSize);
    if (batch.length === 0) return acked;
    const result = await send(batch); // throws when offline: caller retries later
    const ids = result.map((r) => r.order_id);
    await store.remove(ids);
    acked += ids.length;
    if (ids.length === 0) return acked; // server accepted nothing: stop rather than spin
  }
}

export class MemoryQueueStore implements OrderQueueStore {
  private entries = new Map<string, SyncOrder>();
  async put(e: SyncOrder) {
    this.entries.set(e.order.id, e);
  }
  async pending(limit: number) {
    return [...this.entries.values()].slice(0, limit);
  }
  async remove(ids: readonly string[]) {
    for (const id of ids) this.entries.delete(id);
  }
  get size() {
    return this.entries.size;
  }
}
