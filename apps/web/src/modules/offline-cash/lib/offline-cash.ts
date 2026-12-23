import {
  partyOf, syncOfflinePayments, type OfflinePayment, type OfflineSnapshot, type StoredOfflinePayment, type SyncOrder,
} from "@rm/restaurant";
import { failureStatus } from "@/lib/api/client";
import { deviceId } from "@/modules/pos/lib/device";
import { IdbQueueStore } from "@/modules/pos/lib/idb-queue-store";
import { fetchSnapshot, sendOfflinePayment } from "../api-client";
import { offlineStore } from "./offline-store";

const TICK_MS = 15_000;
const SNAPSHOT_EVERY_MS = 60_000;

export interface Till { userId: string; tenantId: string; branchId: string }

export interface OfflineCashState {
  till: Till | null;
  /** What is stored on this device has been read. */
  ready: boolean;
  /** The server can't be reached (no network, or no answer although the browser says "online"). */
  offline: boolean;
  needsLogin: boolean;
  sending: boolean;
  snapshot: OfflineSnapshot | null;
  /** This branch's payments taken on this device, whoever took them. */
  payments: StoredOfflinePayment[];
  /** This device's orders the snapshot may not have. */
  orders: SyncOrder[];
  /** Parties with an order the server refused. */
  refused: ReadonlySet<string>;
}

export const INITIAL_STATE: OfflineCashState = {
  till: null, ready: false, offline: false, needsLogin: false, sending: false, snapshot: null, payments: [], orders: [], refused: new Set(),
};

/**
 * Taking cash without internet, independent of React. While online it keeps the
 * snapshot of open tables fresh; cash taken offline is stored first and sent
 * once the server answers again, after the orders it covers. One per tab.
 */
export class OfflineCash {
  private state = INITIAL_STATE;
  private listeners = new Set<() => void>();
  private readonly store = offlineStore();
  private readonly queue = new IdbQueueStore();
  private refreshing: Promise<void> | null = null;
  private again = false;
  private flushing: Promise<void> | null = null;

  getSnapshot = () => this.state;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  /** Work for this person at this branch until the returned function is called. */
  start(till: Till): () => void {
    this.set({ ...INITIAL_STATE, till, offline: !navigator.onLine });
    const onOnline = () => void this.catchUp();
    const onOffline = () => this.set({ offline: true });
    const timer = setInterval(() => {
      if (document.hidden || !navigator.onLine) return;
      const stale = Date.now() - (this.state.snapshot?.savedAt ?? 0) > SNAPSHOT_EVERY_MS;
      // While the server doesn't answer, asking for the snapshot is also how we notice it is back.
      if (this.state.offline || stale) void this.catchUp();
      else void this.flush();
    }, TICK_MS);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    void this.begin(till).catch(() => this.set({ ready: true })); // no IndexedDB: nothing can be taken offline
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }

  private async begin(till: Till) {
    const old = await this.store.snapshot(till.branchId);
    if (old && old.userId !== till.userId) await this.store.wipe();
    await this.read();
    await this.refresh();
    await this.flush(true); // someone else may be signed in now: try refused ones once more
  }

  private async catchUp() {
    await this.refresh();
    if (!this.state.offline) await this.flush();
  }

  /** The order queue changed: remember its orders, and see whether payments can go now. */
  async ordersChanged() {
    if (!this.state.till) return;
    await this.store.rememberOrders(await this.queue.pending(1000));
    await this.read();
    if (!this.state.offline) await this.catchUp();
  }

  /** Store the payment; false when this device already took cash for the table. Safe on disk once it resolves. */
  async take(p: OfflinePayment): Promise<boolean> {
    const added = await this.store.add(p);
    void navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict it
    await this.read();
    return added;
  }

  async dismissReviewed(id: string) {
    await this.store.dismissReviewed(id);
    await this.read();
  }

  /** Fetch a new snapshot. A call during a running one makes it run once more. */
  refresh(): Promise<void> {
    if (this.refreshing) {
      this.again = true;
      return this.refreshing;
    }
    this.refreshing = (async () => {
      do {
        this.again = false;
        await this.fetchSnapshot();
      } while (this.again);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async fetchSnapshot() {
    const { till } = this.state;
    if (!till) return;
    if (!navigator.onLine) return this.set({ offline: true });
    // Read before asking: only what was done by now is certain to be in the answer.
    const [payments, waiting, known] = await Promise.all([this.store.all(), this.queue.pending(1000), this.store.orders()]);
    try {
      const fresh = await fetchSnapshot(till.branchId);
      if (this.state.till !== till || fresh.userId !== till.userId) return; // someone else signed in meanwhile
      await this.store.saveSnapshot(
        { ...fresh, savedAt: Date.now() },
        payments.filter((p) => p.state === "settled" && p.branchId === till.branchId).map((p) => p.id),
        waiting.map((o) => o.order.id),
        known.filter((o) => o.order.branch_id === till.branchId).map((o) => o.order.id),
      );
      this.set({ offline: false, needsLogin: false });
    } catch (err) {
      const status = failureStatus(err);
      if (status === 401) this.set({ offline: false, needsLogin: true });
      else if (status === 403 || status === 404) await this.store.wipe(); // no longer takes payments here
      else this.set({ offline: true });
    }
    await this.read();
  }

  /** Send what is waiting; `retryFailed` also tries the ones the server refused before. */
  flush(retryFailed = false): Promise<void> {
    this.flushing ??= this.send(retryFailed).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async send(retryFailed: boolean) {
    const { till } = this.state;
    if (!till || !navigator.onLine) return;
    const here = async () => (await this.store.all()).filter((p) => p.branchId === till.branchId);
    if (!(await here()).some((p) => p.state === "waiting" || (retryFailed && p.state === "failed"))) return;
    this.set({ sending: true });
    try {
      const r = await syncOfflinePayments(
        { all: here, add: (p) => this.store.add(p), mark: (id, state, problem) => this.store.mark(id, state, problem) },
        (p) => sendOfflinePayment(p.branchId, {
          id: p.id, sessionId: p.sessionId, label: p.label, drawerId: p.drawerId, total: p.total, tendered: p.tendered,
          takenBy: p.takenBy, takenAt: p.takenAt, sentAt: new Date().toISOString(), deviceId: deviceId(),
          lines: p.lines.map(({ itemId, name, qty, unitPrice }) => ({ itemId, name, qty, unitPrice })),
        }),
        () => this.queue.pending(1000),
        failureStatus,
        retryFailed,
      );
      if (r.stoppedBy === "reauth") this.set({ needsLogin: true });
      if (r.stoppedBy === "retry") this.set({ offline: true });
      if (r.sent > 0) void this.refresh();
    } finally {
      this.set({ sending: false });
      await this.read();
    }
  }

  private async read() {
    const { till } = this.state;
    if (!till) return;
    const [snapshot, payments, waiting, known, rejected] = await Promise.all([
      this.store.snapshot(till.branchId), this.store.all(), this.queue.pending(1000), this.store.orders(), this.queue.rejectedOrders(),
    ]);
    if (this.state.till !== till) return;
    const refusedIds = new Set(rejected.map((r) => r.entry.order.id));
    this.set({
      ready: true,
      snapshot,
      payments: payments.filter((p) => p.branchId === till.branchId),
      orders: [...waiting, ...known].filter((o) => o.order.branch_id === till.branchId && !refusedIds.has(o.order.id)),
      refused: new Set(rejected.map((r) => partyOf(r.entry))),
    });
  }

  private set(patch: Partial<OfflineCashState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }
}

let shared: OfflineCash | null = null;
export const offlineCash = () => (shared ??= new OfflineCash());
