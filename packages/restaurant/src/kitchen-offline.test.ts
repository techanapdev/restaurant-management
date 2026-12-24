import { describe, expect, it } from 'vitest';
import { applyBumps, sendBumps, slipsWithoutServer, type Bump } from './kitchen-offline';
import type { ItemStatus } from './kitchen';

const item = (id: string, status: ItemStatus) => ({ id, status });
const queueOf = (list: Bump[]) => ({ peek: () => list[0], shift: () => void list.shift() });
const statusOf = (e: unknown) => (e as { status?: number }).status ?? null;

describe('applyBumps', () => {
  it('replays changes in order and hides served items', () => {
    const bumps: Bump[] = [
      { itemId: 'a', status: 'preparing' }, { itemId: 'a', status: 'ready' },
      { itemId: 'b', status: 'served' },
    ];
    expect(applyBumps([item('a', 'pending'), item('b', 'ready'), item('c', 'sent')], bumps))
      .toEqual([item('a', 'ready'), item('c', 'sent')]);
  });
  it('ignores a change the item has moved past', () => {
    expect(applyBumps([item('a', 'ready')], [{ itemId: 'a', status: 'ready' }])).toEqual([item('a', 'ready')]);
  });
});

describe('sendBumps', () => {
  it('sends in order and empties the queue', async () => {
    const list: Bump[] = [{ itemId: 'a', status: 'preparing' }, { itemId: 'a', status: 'ready' }];
    const sent: string[] = [];
    expect(await sendBumps(queueOf(list), async (b) => void sent.push(b.status), statusOf)).toEqual({ done: true, refused: [] });
    expect(sent).toEqual(['preparing', 'ready']);
    expect(list).toEqual([]);
  });
  it.each([null, 401, 429, 503])('keeps the change when the answer is %s', async (status) => {
    const list: Bump[] = [{ itemId: 'a', status: 'ready' }];
    const r = await sendBumps(queueOf(list), async () => { throw Object.assign(new Error('x'), { status: status ?? undefined }); }, statusOf);
    expect(r.done).toBe(false);
    expect(list).toHaveLength(1);
  });
  it('drops a refused change and goes on', async () => {
    const list: Bump[] = [{ itemId: 'a', status: 'ready' }, { itemId: 'b', status: 'ready' }];
    const r = await sendBumps(queueOf(list), async (b) => { if (b.itemId === 'a') throw Object.assign(new Error('ไม่ได้'), { status: 422 }); }, statusOf);
    expect(r).toEqual({ done: true, refused: ['ไม่ได้'] });
    expect(list).toEqual([]);
  });
});

describe('slipsWithoutServer', () => {
  const stations = [
    { key: 'hot', name: 'ครัวร้อน', output: 'screen' as const },
    { key: 'bar', name: 'บาร์', output: 'printer' as const },
    { key: 'cold', name: 'ครัวเย็น', output: 'both' as const },
  ];
  const items = ['hot', 'bar', 'cold'].map((k) => ({ id: k, name: k, qty: 1, stationKey: k }));
  it('covers every station once', () => {
    expect(slipsWithoutServer(items, stations).map((t) => t.station.key).sort()).toEqual(['bar', 'cold', 'hot']);
  });
  it('leaves out what the POS printed', () => {
    expect(slipsWithoutServer(items, stations, true).map((t) => t.station.key)).toEqual(['hot']);
  });
  it('has nothing to print without stations', () => {
    expect(slipsWithoutServer(items, [])).toEqual([]);
  });
});
