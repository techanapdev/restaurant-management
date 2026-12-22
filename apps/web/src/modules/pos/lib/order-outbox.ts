import { syncQueue, type SendBatch, type SyncOrder } from "@rm/restaurant";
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
    const onOnline = () => void this.flush();
    const timer = setInterval(() => {
      if (this.state.pending > 0 && navigator.onLine) void this.flush();
    }, RETRY_MS);
    window.addEventListener("online", onOnline);
    this.stop = () => {
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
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
