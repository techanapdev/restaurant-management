import type { DeliveryApp } from './delivery-apps';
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
    /** Taken in a delivery app and keyed in here, with the app's own order number. */
    delivery_app?: DeliveryApp | null;
    delivery_ref?: string | null;
    pay_timing?: 'before' | 'after';
    device_id?: string;
    note?: string | null;
    client_created_at: string;
    /** The kitchen got this order from the POS itself (slip or by word) before it could be sent. */
    ticket_printed_at?: string | null;
  };
  /** Kept on the device for the kitchen slip; never sent. */
  where?: string;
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
  /** Move an order the server refused out of the queue, keeping it for a person to review. */
  reject(entry: SyncOrder, reason: string): Promise<void>;
}

export type SendBatch = (batch: SyncOrder[]) => Promise<Array<{ order_id: string }>>;

export interface SyncResult {
  acked: number;
  rejected: number;
  /** Why syncing stopped early, or null when the queue was drained. */
  stoppedBy: Exclude<SyncFailure, 'reject'> | null;
}

/**
 * Push queued orders until the queue is empty or the server can't be reached.
 * The server skips orders it already has, so resending is always safe.
 * When a batch is refused, orders are retried one by one so a single bad
 * order is set aside without blocking the rest.
 */
export async function syncQueue(
  store: OrderQueueStore,
  send: SendBatch,
  statusOf: (err: unknown) => number | null,
  batchSize = 20,
): Promise<SyncResult> {
  const result: SyncResult = { acked: 0, rejected: 0, stoppedBy: null };

  const sendAndAck = async (batch: SyncOrder[]) => {
    const ids = (await send(batch)).map((r) => r.order_id);
    await store.remove(ids);
    result.acked += ids.length;
    return ids.length;
  };

  for (;;) {
    const batch = await store.pending(batchSize);
    if (batch.length === 0) return result;
    try {
      if ((await sendAndAck(batch)) === 0) return result; // nothing accepted: don't spin
      continue;
    } catch (err) {
      const kind = classifySyncFailure(statusOf(err));
      if (kind !== 'reject') return { ...result, stoppedBy: kind };
    }
    for (const entry of batch) {
      try {
        await sendAndAck([entry]);
      } catch (err) {
        const kind = classifySyncFailure(statusOf(err));
        if (kind !== 'reject') return { ...result, stoppedBy: kind };
        await store.reject(entry, err instanceof Error ? err.message : String(err));
        result.rejected += 1;
      }
    }
  }
}

export class MemoryQueueStore implements OrderQueueStore {
  private entries = new Map<string, SyncOrder>();
  readonly rejected: Array<{ entry: SyncOrder; reason: string }> = [];
  async put(e: SyncOrder) {
    this.entries.set(e.order.id, e);
  }
  async pending(limit: number) {
    return [...this.entries.values()].slice(0, limit);
  }
  async remove(ids: readonly string[]) {
    for (const id of ids) this.entries.delete(id);
  }
  async reject(entry: SyncOrder, reason: string) {
    this.entries.delete(entry.order.id);
    this.rejected.push({ entry, reason });
  }
  get size() {
    return this.entries.size;
  }
}

/**
 * What to do with queued orders after a failed sync.
 * - retry:  network down, timeout, rate limit or server error; keep and try later.
 * - reauth: signed out; keep and ask the user to sign in again.
 * - reject: the server refused these orders (validation/permission/rule); set
 *           them aside for a person, never resend forever.
 */
export type SyncFailure = 'retry' | 'reauth' | 'reject';

export function classifySyncFailure(status: number | null): SyncFailure {
  if (status === null || status === 408 || status === 429 || status >= 500) return 'retry';
  if (status === 401) return 'reauth';
  return 'reject';
}
