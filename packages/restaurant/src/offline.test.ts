import { describe, expect, it } from 'vitest';
import { newId } from './ids';
import { flushQueue, MemoryQueueStore, type SyncOrder } from './offline';

const order = (): SyncOrder => ({
  order: { id: newId(), tenant_id: 't', branch_id: 'b', channel: 'takeaway', client_created_at: new Date().toISOString() },
  items: [{ id: newId(), name: 'x', qty: 1, unit_price: 10 }],
});

describe('flushQueue', () => {
  it('drains the queue in batches', async () => {
    const store = new MemoryQueueStore();
    for (let i = 0; i < 5; i++) await store.put(order());
    const sent: number[] = [];
    const n = await flushQueue(store, async (b) => (sent.push(b.length), b.map((e) => ({ order_id: e.order.id }))), 2);
    expect(n).toBe(5);
    expect(sent).toEqual([2, 2, 1]);
    expect(store.size).toBe(0);
  });

  it('keeps orders when offline so they can be resent', async () => {
    const store = new MemoryQueueStore();
    await store.put(order());
    await expect(flushQueue(store, async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    expect(store.size).toBe(1);
  });

  it('ids are time-ordered', () => {
    const a = newId();
    const b = newId();
    expect(a < b).toBe(true);
  });
});
