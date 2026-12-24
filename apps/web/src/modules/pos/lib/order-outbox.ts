import { syncQueue, type SendBatch, type SyncOrder } from "@rm/restaurant";
import { connection } from "@/lib/connection";
import type { IdbQueueStore } from "./idb-queue-store";

const RETRY_MS = 15_000;

export interface OutboxState {
  pending: number;
  rejected: number;
  syncing: boolean;
  needsLogin: boolean;
  lastSyncedAt: number | null;
}

export const INITIAL_OUTBOX_STATE: OutboxState = {
  pending: 0, rejected: 0, syncing: false, needsLogin: false, lastSyncedAt: null,
};

/**
 * Durable outbox for POS orders, independent of React. Orders are written to
 * IndexedDB first; uploading runs in the background now, when the browser comes
 * back online, and every 15 s while anything is waiting. Only one upload runs
 * at a time. UI reads it through useSyncExternalStore.
 */
export class OrderOutbox {
  private state = INITIAL_OUTBOX_STATE;
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private stop: (() => void) | null = null;

  constructor(
    private readonly store: IdbQueueStore,
    private readonly send: SendBatch,
    private readonly statusOf: (err: unknown) => number | null,
  ) {}

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop?.();
    };
  };

  /** Resolves once the order is safely stored on this device. */
  async enqueue(order: SyncOrder) {
    await this.store.put(order);
    await this.refreshCounts();
    void this.flush();
  }

  /**
   * Try to upload one order right away (e.g. before taking payment for it).
   * "queued" means it is still waiting on this device (offline, server busy).
   */
  async uploadNow(orderId: string): Promise<"synced" | "queued" | "rejected"> {
    if (!connection.isOnline()) return "queued"; // known to be down: don't make the kitchen wait for a timeout
    // A run already in progress may have read the queue before this order was
    // added, so wait for it and then run once more.
    await this.flush();
    await this.flush();
    if ((await this.store.pending(1000)).some((o) => o.order.id === orderId)) return "queued";
    if ((await this.store.rejectedOrders()).some((r) => r.entry.order.id === orderId)) return "rejected";
    return "synced";
  }

  /** Orders still on this device, oldest first. */
  waitingOrders = () => this.store.pending(200);

  /**
   * The kitchen got the order from this device. False when it was sent in the
   * meantime (the kitchen has it from the server too).
   */
  async kitchenTold(orderId: string): Promise<boolean> {
    await this.running; // an upload on its way may be about to deliver it
    const kept = await this.store.markPrinted(orderId, new Date().toISOString());
    await this.refreshCounts();
    return kept;
  }

  rejectedOrders = () => this.store.rejectedOrders();

  /** Send a refused order again after a person fixed it. Queued before it leaves the refused list, so it can't be lost. */
  async resend(order: SyncOrder) {
    await this.store.put(order);
    await this.discardRejected(order.order.id);
    await this.flush();
    await this.flush(); // a run already in progress may have missed it
  }

  async discardRejected(orderId: string) {
    await this.store.dismissRejected(orderId);
    await this.refreshCounts();
  }

  flush(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run() {
    this.set({ syncing: true });
    try {
      const r = await syncQueue(this.store, this.send, this.statusOf);
      this.set({
        needsLogin: r.stoppedBy === "reauth",
        lastSyncedAt: r.stoppedBy === null ? Date.now() : this.state.lastSyncedAt,
      });
    } finally {
      this.set({ syncing: false });
      await this.refreshCounts();
    }
  }

  private start() {
    const onChange = () => {
      if (connection.isOnline()) void this.flush();
    };
    const timer = setInterval(() => {
      if (this.state.pending > 0 && connection.isOnline()) void this.flush();
    }, RETRY_MS);
    const unsubscribe = connection.subscribe(onChange);
    this.stop = () => {
      clearInterval(timer);
      unsubscribe();
      this.stop = null;
    };
    void this.refreshCounts().then(() => this.flush());
  }

  private async refreshCounts() {
    this.set(await this.store.counts());
  }

  private set(patch: Partial<OutboxState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }
}
