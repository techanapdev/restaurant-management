import { describe, expect, it } from 'vitest';
import { newId } from './ids';
import { classifySyncFailure, MemoryQueueStore, syncQueue, type SendBatch, type SyncOrder } from './offline';

const order = (name = 'x'): SyncOrder => ({
  order: { id: newId(), tenant_id: 't', branch_id: 'b', channel: 'takeaway', client_created_at: new Date().toISOString() },
  items: [{ id: newId(), name, qty: 1, unit_price: 10 }],
});

class HttpError extends Error {
  constructor(readonly status: number | null) {
    super(`status ${status}`);
  }
}
const statusOf = (e: unknown) => (e instanceof HttpError ? e.status : null);
const ackAll: SendBatch = async (b) => b.map((e) => ({ order_id: e.order.id }));

async function storeWith(...orders: SyncOrder[]) {
  const s = new MemoryQueueStore();
  for (const o of orders) await s.put(o);
  return s;
}

describe('syncQueue', () => {
  it('drains the queue in batches', async () => {
    const store = await storeWith(...Array.from({ length: 5 }, () => order()));
    const sizes: number[] = [];
    const r = await syncQueue(store, async (b) => (sizes.push(b.length), ackAll(b)), statusOf, 2);
    expect(r).toEqual({ acked: 5, rejected: 0, stoppedBy: null });
    expect(sizes).toEqual([2, 2, 1]);
  });

  it('keeps everything when offline', async () => {
    const store = await storeWith(order(), order());
    const r = await syncQueue(store, async () => { throw new HttpError(null); }, statusOf);
    expect(r.stoppedBy).toBe('retry');
    expect(store.size).toBe(2);
  });

  it('stops for re-login on 401 and keeps orders', async () => {
    const store = await storeWith(order());
    const r = await syncQueue(store, async () => { throw new HttpError(401); }, statusOf);
    expect(r.stoppedBy).toBe('reauth');
    expect(store.size).toBe(1);
  });

  it('sets aside only the order the server refuses', async () => {
    const bad = order('bad');
    const store = await storeWith(order(), bad, order());
    const send: SendBatch = async (b) => {
      if (b.some((e) => e.items[0]!.name === 'bad')) throw new HttpError(422);
      return ackAll(b);
    };
    const r = await syncQueue(store, send, statusOf);
    expect(r).toEqual({ acked: 2, rejected: 1, stoppedBy: null });
    expect(store.size).toBe(0);
    expect(store.rejected.map((x) => x.entry.order.id)).toEqual([bad.order.id]);
  });

  it('ids are time-ordered', () => {
    const a = newId();
    const b = newId();
    expect(a < b).toBe(true);
  });
});

describe('classifySyncFailure', () => {
  it('retries transient failures, rejects client errors', () => {
    expect([null, 408, 429, 500, 503].map(classifySyncFailure)).toEqual(['retry', 'retry', 'retry', 'retry', 'retry']);
    expect(classifySyncFailure(401)).toBe('reauth');
    expect([400, 403, 409, 422].map(classifySyncFailure)).toEqual(['reject', 'reject', 'reject', 'reject']);
  });
});
