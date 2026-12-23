import { describe, expect, it } from 'vitest';
import {
  alignPoint, contains, defaultTableSize, editorReducer, initialEditor, nextTableLabel, normRotation, overlappingTables, overlaps,
  zoneAt, type Plan, type PlanElement, type PlanTable,
} from './floor-plan';

const table = (id: string, x: number, y: number, extra: Partial<PlanTable> = {}): PlanTable => ({
  id, label: id, seats: 4, shape: 'rect', x, y, w: 120, h: 80, rotation: 0, ...extra,
});
const zone = (id: string, x: number, y: number, w: number, h: number, rotation = 0): PlanElement => ({
  id, kind: 'zone', label: id, color: '#ffffff', assetId: null, x, y, w, h, rotation,
});
const plan = (over: Partial<Plan> = {}): Plan => ({ name: 'A', width: 1000, height: 800, tables: [], elements: [], ...over });

describe('geometry', () => {
  it('contains respects rotation', () => {
    const b = { x: 100, y: 100, w: 200, h: 20, rotation: 0 };
    expect(contains(b, { x: 190, y: 100 })).toBe(true);
    expect(contains({ ...b, rotation: 90 }, { x: 190, y: 100 })).toBe(false);
    expect(contains({ ...b, rotation: 90 }, { x: 100, y: 190 })).toBe(true);
  });
  it('overlaps uses the rotated shapes', () => {
    expect(overlaps(table('a', 100, 100), table('b', 200, 100))).toBe(true);
    expect(overlaps(table('a', 100, 100), table('b', 220, 100))).toBe(false); // edges touch only
    // Two thin bars crossing like an X, whose bounding boxes would always overlap:
    const bar = { x: 0, y: 0, w: 200, h: 10, rotation: 45 };
    expect(overlaps(bar, { ...bar, x: 150, y: -150 })).toBe(false);
    expect(overlaps(bar, { ...bar, rotation: 135 })).toBe(true);
  });
  it('lists overlapping tables', () => {
    expect([...overlappingTables([table('a', 100, 100), table('b', 150, 120), table('c', 600, 600)])].sort()).toEqual(['a', 'b']);
  });
  it('picks the smallest zone a point stands in', () => {
    const zones = [zone('big', 500, 400, 1000, 800), zone('vip', 200, 200, 200, 200)];
    expect(zoneAt({ x: 220, y: 210 }, zones)?.id).toBe('vip');
    expect(zoneAt({ x: 800, y: 600 }, zones)?.id).toBe('big');
    expect(zoneAt({ x: 1200, y: 10 }, zones)).toBeNull();
  });
  it('normalises rotation and sizes tables by seats', () => {
    expect(normRotation(-90)).toBe(270);
    expect(normRotation(375)).toBe(15);
    expect(defaultTableSize('rect', 2)).toEqual({ w: 70, h: 70 });
    expect(defaultTableSize('rect', 6)).toEqual({ w: 180, h: 80 });
    expect(defaultTableSize('round', 8).w).toBe(150);
  });
  it('numbers new tables after the highest', () => {
    expect(nextTableLabel(['T1', 'T9', 'T10', 'VIP', 'T2a'])).toBe('T11');
    expect(nextTableLabel([])).toBe('T1');
  });
});

describe('editorReducer', () => {
  const start = initialEditor(plan({ tables: [table('t1', 200, 200)] }));

  it('adds a table with the next label, snapped, selected', () => {
    const s = editorReducer(start, { type: 'addTable', id: 'n', shape: 'round', seats: 4, at: { x: 503, y: 297 } });
    const t = s.plan.tables.find((x) => x.id === 'n')!;
    expect([t.label, t.x, t.y, t.shape]).toEqual(['T1', 500, 300, 'round']); // 't1' isn't a 'T<n>' label
    expect(s.selectedId).toBe('n');
    expect(s.dirty).toBe(true);
  });
  it('a drag is one undo step and stays inside the area', () => {
    let s = editorReducer(start, { type: 'gestureStart' });
    s = editorReducer(s, { type: 'moveTo', id: 't1', x: 400, y: 300 });
    s = editorReducer(s, { type: 'moveTo', id: 't1', x: 5000, y: -20 });
    expect([s.plan.tables[0]!.x, s.plan.tables[0]!.y]).toEqual([1000, 0]);
    s = editorReducer(s, { type: 'undo' });
    expect([s.plan.tables[0]!.x, s.plan.tables[0]!.y]).toEqual([200, 200]);
    s = editorReducer(s, { type: 'redo' });
    expect(s.plan.tables[0]!.x).toBe(1000);
  });
  it('rotates, nudges, duplicates and removes the selection', () => {
    let s = editorReducer(start, { type: 'select', id: 't1' });
    s = editorReducer(s, { type: 'rotate', by: -15 });
    s = editorReducer(s, { type: 'nudge', dx: 10, dy: 0 });
    expect([s.plan.tables[0]!.rotation, s.plan.tables[0]!.x]).toEqual([345, 210]);
    s = editorReducer(s, { type: 'duplicate', newId: 'copy' });
    expect(s.plan.tables.map((t) => t.label)).toEqual(['t1', 'T1']);
    expect(s.selectedId).toBe('copy');
    s = editorReducer(s, { type: 'remove' });
    expect(s.plan.tables).toHaveLength(1);
    expect(s.selectedId).toBeNull();
  });
  it('keeps tables at least 30 cm when resizing', () => {
    const s = editorReducer(start, { type: 'resize', id: 't1', w: 5, h: 200 });
    expect([s.plan.tables[0]!.w, s.plan.tables[0]!.h]).toEqual([30, 200]);
  });
  it('puts new zones under the other elements', () => {
    let s = editorReducer(start, { type: 'addElement', id: 'k', kind: 'kitchen', at: { x: 100, y: 100 } });
    s = editorReducer(s, { type: 'addElement', id: 'z', kind: 'zone', at: { x: 100, y: 100 } });
    expect(s.plan.elements.map((e) => e.id)).toEqual(['z', 'k']);
  });
  it('shrinking the area pulls items back inside', () => {
    const s = editorReducer(start, { type: 'patchArea', patch: { width: 150 } });
    expect(s.plan.tables[0]!.x).toBe(150);
  });
  it('saved clears dirty; undo with no history is a no-op', () => {
    expect(editorReducer(start, { type: 'undo' })).toBe(start);
    const s = editorReducer(editorReducer(start, { type: 'rotate', by: 90 }), { type: 'saved' });
    expect(s.dirty).toBe(false);
  });
});

describe('own assets, alignment and deleted tables', () => {
  it('adds an own asset in its real size', () => {
    const s = editorReducer(initialEditor(plan()), { type: 'addAsset', id: 'e1', asset: { id: 'as1', w: 150, h: 60 }, at: { x: 203, y: 98 } });
    expect(s.plan.elements[0]).toMatchObject({ kind: 'custom', assetId: 'as1', x: 200, y: 100, w: 150, h: 60 });
    expect(s.selectedId).toBe('e1');
  });
  it('lines up with the nearest centre line within reach', () => {
    const others = [{ x: 200, y: 100 }, { x: 206, y: 400 }];
    expect(alignPoint({ x: 207, y: 250 }, others)).toEqual({ x: 206, y: 250, guideX: 206, guideY: null });
    expect(alignPoint({ x: 500, y: 109 }, others)).toEqual({ x: 500, y: 100, guideX: null, guideY: 100 });
  });
  it('a deleted table does not come back with undo', () => {
    let s = initialEditor(plan({ tables: [table('a', 100, 100), table('b', 400, 100)] }));
    s = editorReducer({ ...s, selectedId: 'a' }, { type: 'nudge', dx: 10, dy: 0 });
    s = editorReducer(s, { type: 'forgetTable', id: 'a' });
    expect(s.selectedId).toBeNull();
    s = editorReducer(s, { type: 'undo' });
    expect(s.plan.tables.map((t) => t.id)).toEqual(['b']);
  });
});
