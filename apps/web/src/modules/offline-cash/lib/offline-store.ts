import type { OfflinePayment, OfflinePaymentState, OfflinePaymentStore, OfflineSnapshot, StoredOfflinePayment, SyncOrder } from "@rm/restaurant";

const DB_NAME = "rm-offline-cash";
const DB_VERSION = 1;
const PAYMENTS = "payments";
const SNAPSHOTS = "snapshots";
/** This device's orders not in the snapshot yet, kept a little longer than the upload queue keeps them. */
const ORDERS = "orders";

/**
 * What taking cash offline needs on this device (IndexedDB): the last snapshot
 * per branch, and the payments. Snapshots can be thrown away at any time;
 * a payment is only removed once the server has it.
 */
export class OfflineStore implements OfflinePaymentStore {
  private db: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(PAYMENTS, { keyPath: "id" });
        req.result.createObjectStore(SNAPSHOTS, { keyPath: "branchId" });
        req.result.createObjectStore(ORDERS, { keyPath: "order.id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.db = null; // let the next call try again
        reject(req.error);
      };
    });
    return this.db;
  }

  /** `strict`: on disk before it resolves, so a power cut right after can't lose it. */
  private async tx<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => T): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode, { durability: "strict" });
      const out = work(tx);
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  private async list<T>(store: string): Promise<T[]> {
    const req = await this.tx([store], "readonly", (tx) => tx.objectStore(store).getAll());
    return req.result as T[];
  }

  all = () => this.list<StoredOfflinePayment>(PAYMENTS);

  async add(p: OfflinePayment): Promise<boolean> {
    let added = false;
    await this.tx([PAYMENTS], "readwrite", (tx) => {
      const store = tx.objectStore(PAYMENTS);
      // Checked in the same transaction: two tabs can't both take it.
      const req = store.getAll();
      req.onsuccess = () => {
        if ((req.result as StoredOfflinePayment[]).some((o) => o.sessionId === p.sessionId)) return;
        store.put({ ...p, state: "waiting" } satisfies StoredOfflinePayment);
        added = true;
      };
    });
    return added;
  }

  async mark(id: string, state: OfflinePaymentState, problem?: string) {
    await this.tx([PAYMENTS], "readwrite", (tx) => {
      const store = tx.objectStore(PAYMENTS);
      const req = store.get(id);
      req.onsuccess = () => {
        const p = req.result as StoredOfflinePayment | undefined;
        // Another tab may have sent it already; never go back to unsent.
        if (p && (p.state === "waiting" || p.state === "failed")) store.put({ ...p, state, problem } satisfies StoredOfflinePayment);
      };
    });
  }

  /** Staff saw that a payment is with the manager now. */
  async dismissReviewed(id: string) {
    await this.tx([PAYMENTS], "readwrite", (tx) => {
      const store = tx.objectStore(PAYMENTS);
      const req = store.get(id);
      req.onsuccess = () => {
        if ((req.result as StoredOfflinePayment | undefined)?.state === "review") store.delete(id);
      };
    });
  }

  async snapshot(branchId: string): Promise<OfflineSnapshot | null> {
    const req = await this.tx([SNAPSHOTS], "readonly", (tx) => tx.objectStore(SNAPSHOTS).get(branchId));
    return (req.result as OfflineSnapshot | undefined) ?? null;
  }

  /**
   * Replace the branch's snapshot. `settledBefore` and `waitingBefore` were read
   * before it was fetched: those settled payments and the other remembered
   * orders are in it now, so they are no longer needed.
   */
  async saveSnapshot(s: OfflineSnapshot, settledBefore: readonly string[], waitingBefore: readonly string[], knownBefore: readonly string[]) {
    await this.tx([SNAPSHOTS, PAYMENTS, ORDERS], "readwrite", (tx) => {
      tx.objectStore(SNAPSHOTS).put(s);
      for (const id of settledBefore) tx.objectStore(PAYMENTS).delete(id);
      for (const id of knownBefore) if (!waitingBefore.includes(id)) tx.objectStore(ORDERS).delete(id);
    });
  }

  orders = () => this.list<SyncOrder>(ORDERS);

  async rememberOrders(orders: readonly SyncOrder[]) {
    if (orders.length > 0) await this.tx([ORDERS], "readwrite", (tx) => orders.forEach((o) => tx.objectStore(ORDERS).put(o)));
  }

  /** Forget the shop's tables and orders (sign-out, another user). Payments stay. */
  async wipe() {
    await this.tx([SNAPSHOTS, ORDERS], "readwrite", (tx) => {
      tx.objectStore(SNAPSHOTS).clear();
      tx.objectStore(ORDERS).clear();
    });
  }
}

let shared: OfflineStore | null = null;
export const offlineStore = () => (shared ??= new OfflineStore());

/** Forget the previous user on this device: cached pages and the table snapshot, never unsent payments. */
export function forgetUser() {
  navigator.serviceWorker?.controller?.postMessage("clear-cache");
  void offlineStore().wipe().catch(() => {}); // no IndexedDB: nothing was stored
}
