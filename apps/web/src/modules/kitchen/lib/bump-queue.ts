import { sendBumps, type Bump } from "@rm/restaurant";
import { failureStatus } from "@/lib/api/client";
import { connection } from "@/lib/connection";
import { updateKitchenItem } from "../api-client";
import type { UpdateItemBody } from "../schema";

const RETRY_MS = 15_000;
const EMPTY: readonly Bump[] = [];

/**
 * Status changes of one branch's kitchen, kept in localStorage until the
 * server has them: a screen that loses its connection (or restarts) keeps
 * what the cook tapped and sends it, in order, when it is back.
 */
class BumpQueue {
  private bumps: readonly Bump[];
  private listeners = new Set<() => void>();
  private running: Promise<string[]> | null = null;
  private onSent: (b: Bump) => void = () => {};

  constructor(private readonly key: string) {
    this.bumps = this.read();
  }

  getSnapshot = () => this.bumps;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  /** Resolves with the reasons of changes the server refused. */
  push(bump: Bump): Promise<string[]> {
    this.save([...this.bumps, bump]);
    return this.flush();
  }

  flush(): Promise<string[]> {
    if (this.bumps.length === 0 || !connection.isOnline()) return Promise.resolve([]);
    this.running ??= sendBumps(
      { peek: () => this.bumps[0], shift: () => this.save(this.bumps.slice(1)) },
      async (b) => {
        await updateKitchenItem(b.itemId, { status: b.status as UpdateItemBody["status"] });
        this.onSent(b); // before it leaves the queue, so the item never shows its old status again
      },
      failureStatus,
    ).then((r) => r.refused).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Send again whenever the connection returns; also now and then, for a busy server. */
  start(onSent: (b: Bump) => void, onRefused: (reasons: string[]) => void): () => void {
    this.onSent = onSent;
    const go = () => void this.flush().then((r) => r.length > 0 && onRefused(r));
    go();
    const timer = setInterval(go, RETRY_MS);
    const stop = connection.subscribe(go);
    return () => {
      clearInterval(timer);
      stop();
    };
  }

  private save(next: readonly Bump[]) {
    this.bumps = next;
    try {
      if (next.length > 0) localStorage.setItem(this.key, JSON.stringify(next));
      else localStorage.removeItem(this.key);
    } catch {
      // Storage full or disabled: still sent while this page stays open.
    }
    for (const l of this.listeners) l();
  }

  private read(): readonly Bump[] {
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? "[]") as unknown;
      return Array.isArray(saved) ? (saved as Bump[]) : EMPTY;
    } catch {
      return EMPTY;
    }
  }
}

const queues = new Map<string, BumpQueue>();

/** One queue per branch in this tab. */
export function bumpQueue(branchId: string): BumpQueue {
  let q = queues.get(branchId);
  if (!q) queues.set(branchId, (q = new BumpQueue(`rm-kitchen:bumps:${branchId}`)));
  return q;
}

export const noBumps = () => EMPTY;
