import type { OrderQueueStore, SyncOrder } from "@rm/restaurant";

const DB_NAME = "rm-pos";
const DB_VERSION = 1;
const PENDING = "pending";
const REJECTED = "rejected";

export interface RejectedOrder {
  entry: SyncOrder;
  reason: string;
  rejectedAt: string;
}

/**
 * Durable order queue in IndexedDB. Survives reloads, crashes and power loss,
 * so an order taken offline is never lost before the server acknowledges it.
 */
export class IdbQueueStore implements OrderQueueStore {
  private db: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PENDING)) db.createObjectStore(PENDING, { keyPath: "order.id" });
        if (!db.objectStoreNames.contains(REJECTED)) db.createObjectStore(REJECTED, { keyPath: "entry.order.id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  private async tx<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => T): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const out = work(tx);
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async put(entry: SyncOrder) {
    await this.tx([PENDING], "readwrite", (tx) => tx.objectStore(PENDING).put(entry));
  }

  async pending(limit: number): Promise<SyncOrder[]> {
    // UUIDv7 keys sort by creation time, so this sends the oldest first.
    const req = await this.tx([PENDING], "readonly", (tx) => tx.objectStore(PENDING).getAll(undefined, limit));
    return req.result as SyncOrder[];
  }

  /** Note on a waiting order that the kitchen has it. False when it is no longer waiting. */
  async markPrinted(orderId: string, at: string): Promise<boolean> {
    let found = false;
    await this.tx([PENDING], "readwrite", (tx) => {
      const store = tx.objectStore(PENDING);
      const req = store.get(orderId);
      req.onsuccess = () => {
        const entry = req.result as SyncOrder | undefined;
        if (!entry) return;
        found = true;
        store.put({ ...entry, order: { ...entry.order, ticket_printed_at: at } });
      };
    });
    return found;
  }

  async remove(orderIds: readonly string[]) {
    await this.tx([PENDING], "readwrite", (tx) => {
      for (const id of orderIds) tx.objectStore(PENDING).delete(id);
    });
  }

  async reject(entry: SyncOrder, reason: string) {
    await this.tx([PENDING, REJECTED], "readwrite", (tx) => {
      tx.objectStore(PENDING).delete(entry.order.id);
      tx.objectStore(REJECTED).put({ entry, reason, rejectedAt: new Date().toISOString() } satisfies RejectedOrder);
    });
  }

  async counts(): Promise<{ pending: number; rejected: number }> {
    const [p, r] = await this.tx([PENDING, REJECTED], "readonly", (tx) => [
      tx.objectStore(PENDING).count(),
      tx.objectStore(REJECTED).count(),
    ]);
    return { pending: p.result, rejected: r.result };
  }

  async rejectedOrders(): Promise<RejectedOrder[]> {
    const req = await this.tx([REJECTED], "readonly", (tx) => tx.objectStore(REJECTED).getAll());
    return req.result as RejectedOrder[];
  }

  /** A person reviewed a refused order and dismissed it. */
  async dismissRejected(orderId: string) {
    await this.tx([REJECTED], "readwrite", (tx) => tx.objectStore(REJECTED).delete(orderId));
  }
}
