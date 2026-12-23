import { describe, expect, it } from 'vitest';
import { IDLE, floorDrop, floorTap, groupByZone, sessionClock } from './tables';

const t0 = new Date('2026-12-22T12:00:00Z');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe('sessionClock', () => {
  it('a la carte tables only count seated time', () => {
    expect(sessionClock(t0, null, at(42))).toEqual({ seatedMinutes: 42, remainingMinutes: null, state: 'ok' });
  });
  it('buffet tables count down, warn, then go overdue', () => {
    expect(sessionClock(t0, at(90), at(30)).state).toBe('ok');
    expect(sessionClock(t0, at(90), at(80))).toEqual({ seatedMinutes: 80, remainingMinutes: 10, state: 'ending' });
    expect(sessionClock(t0, at(90), at(95))).toMatchObject({ remainingMinutes: -5, state: 'overdue' });
  });
});

describe('groupByZone', () => {
  it('groups by zone in first-seen order', () => {
    const r = groupByZone([{ id: 1, zone: 'ใน' }, { id: 2, zone: null }, { id: 3, zone: 'ใน' }, { id: 4, zone: 'นอก' }]);
    expect(r.map((g) => [g.zone, g.tables.map((t) => t.id)])).toEqual([['ใน', [1, 3]], ['อื่น ๆ', [2]], ['นอก', [4]]]);
  });
});

describe('floorTap', () => {
  const free = (id: string) => ({ id, sessionId: null });
  const busy = (id: string, sessionId: string) => ({ id, sessionId });

  it('idle: a free table starts seating, a busy one selects (and deselects) its party', () => {
    expect(floorTap(IDLE, free('t1')).mode).toEqual({ kind: 'seat', tableIds: ['t1'] });
    const selected = floorTap(IDLE, busy('t2', 's1')).mode;
    expect(selected).toEqual({ kind: 'idle', selectedSessionId: 's1' });
    expect(floorTap(selected, busy('t3', 's1')).mode).toEqual(IDLE);
  });

  it('seat: toggles free tables, ignores busy ones, returns to idle when empty', () => {
    let m = floorTap(IDLE, free('t1')).mode;
    m = floorTap(m, free('t2')).mode;
    expect(m).toEqual({ kind: 'seat', tableIds: ['t1', 't2'] });
    expect(floorTap(m, busy('t3', 's1')).mode).toBe(m);
    m = floorTap(m, free('t1')).mode;
    expect(floorTap(m, free('t2')).mode).toEqual(IDLE);
  });

  it('add: a free table becomes a command; busy tables are ignored', () => {
    const add = { kind: 'add', sessionId: 's1' } as const;
    expect(floorTap(add, busy('t9', 's2')).command).toBeNull();
    expect(floorTap(add, free('t4'))).toEqual({
      mode: { kind: 'idle', selectedSessionId: 's1' },
      command: { kind: 'addTable', sessionId: 's1', tableId: 't4' },
    });
  });

  it('merge: only another party can be merged in', () => {
    const merge = { kind: 'merge', targetId: 's1' } as const;
    expect(floorTap(merge, free('t1')).command).toBeNull();
    expect(floorTap(merge, busy('t1', 's1')).command).toBeNull();
    expect(floorTap(merge, busy('t5', 's2')).command).toEqual({ kind: 'merge', targetId: 's1', sourceId: 's2' });
  });
});

describe('move and drop', () => {
  const free = (id: string) => ({ id, sessionId: null });
  const busy = (id: string, sessionId: string) => ({ id, sessionId });

  it('move mode takes a free table only', () => {
    const m = { kind: 'move', sessionId: 's1', fromTableId: 't1' } as const;
    expect(floorTap(m, busy('t2', 's2'))).toEqual({ mode: m, command: null });
    expect(floorTap(m, free('t3'))).toEqual({
      mode: { kind: 'idle', selectedSessionId: 's1' },
      command: { kind: 'moveTable', sessionId: 's1', fromTableId: 't1', toTableId: 't3' },
    });
  });
  it('offers move or keep both when a party lands on a free table', () =>
    expect(floorDrop(busy('t1', 's1'), free('t2')).map((c) => c.kind === 'command' && c.command.kind)).toEqual(['moveTable', 'addTable']));
  it('adds a free table to the party it lands on', () =>
    expect(floorDrop(free('t1'), busy('t2', 's2'))).toEqual([{ kind: 'command', command: { kind: 'addTable', sessionId: 's2', tableId: 't1' } }]));
  it('merges into the party it lands on, never into itself', () => {
    expect(floorDrop(busy('t1', 's1'), busy('t2', 's2'))).toEqual([{ kind: 'command', command: { kind: 'merge', targetId: 's2', sourceId: 's1' } }]);
    expect(floorDrop(busy('t1', 's1'), busy('t2', 's1'))).toEqual([]);
    expect(floorDrop(busy('t1', 's1'), busy('t1', 's1'))).toEqual([]);
  });
  it('seats a new party at two free tables', () =>
    expect(floorDrop(free('t1'), free('t2'))).toEqual([{ kind: 'seat', tableIds: ['t1', 't2'] }]));
});
