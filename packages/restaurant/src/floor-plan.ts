/**
 * Virtual floor plan: geometry and the editor's state, as pure functions.
 * Units are centimetres; every box is centre-based (x, y) with a rotation in degrees.
 */

export type TableShape = 'rect' | 'round' | 'booth';
export type ElementKind =
  | 'zone' | 'wall' | 'door' | 'window' | 'counter' | 'kitchen' | 'bar' | 'restroom' | 'stairs' | 'plant' | 'label'
  | 'cashier' | 'buffet' | 'sofa' | 'pillar' | 'fridge' | 'sink' | 'screen'
  /** The shop's own model; `assetId` says which. */
  | 'custom';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}
export interface PlanTable extends Box {
  id: string;
  label: string;
  seats: number;
  shape: TableShape;
}
export interface PlanElement extends Box {
  id: string;
  kind: ElementKind;
  label: string | null;
  color: string | null;
  assetId: string | null;
}
export interface Plan {
  name: string;
  width: number;
  height: number;
  tables: PlanTable[];
  elements: PlanElement[];
}
export interface Point {
  x: number;
  y: number;
}

export const GRID_CM = 10;
export const MIN_TABLE_CM = 30;

export const snap = (v: number, grid = GRID_CM) => Math.round(v / grid) * grid;
export const normRotation = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;

/** Corners of a rotated box, clockwise from top-left. */
export function corners(b: Box): Point[] {
  const r = (b.rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const offsets: Array<[number, number]> = [
    [-b.w / 2, -b.h / 2],
    [b.w / 2, -b.h / 2],
    [b.w / 2, b.h / 2],
    [-b.w / 2, b.h / 2],
  ];
  return offsets.map(([dx, dy]) => ({ x: b.x + dx * cos - dy * sin, y: b.y + dx * sin + dy * cos }));
}

/** Axis-aligned bounds of a (possibly rotated) box. */
export function bounds(b: Box) {
  const cs = corners(b);
  const xs = cs.map((c) => c.x);
  const ys = cs.map((c) => c.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Is the point inside the rotated box? (Same test as the database's app.element_contains.) */
export function contains(b: Box, p: Point): boolean {
  const r = (b.rotation * Math.PI) / 180;
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const u = dx * Math.cos(r) + dy * Math.sin(r);
  const v = -dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(u) <= b.w / 2 + 1e-9 && Math.abs(v) <= b.h / 2 + 1e-9;
}

/** Do two rotated boxes overlap (more than touching)? Separating-axis test. */
export function overlaps(a: Box, b: Box): boolean {
  const ca = corners(a);
  const cb = corners(b);
  for (const poly of [ca, cb]) {
    for (let i = 0; i < 2; i++) {
      const p1 = poly[i]!;
      const p2 = poly[i + 1]!;
      const axis = { x: p2.y - p1.y, y: p1.x - p2.x };
      const project = (ps: Point[]) => ps.map((p) => p.x * axis.x + p.y * axis.y);
      const pa = project(ca);
      const pb = project(cb);
      const eps = 1e-6 * Math.hypot(axis.x, axis.y);
      if (Math.max(...pa) <= Math.min(...pb) + eps || Math.max(...pb) <= Math.min(...pa) + eps) return false;
    }
  }
  return true;
}

/** Ids of tables that overlap another table (shown as a warning; saving is still allowed). */
export function overlappingTables(tables: PlanTable[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < tables.length; i++)
    for (let j = i + 1; j < tables.length; j++)
      if (overlaps(tables[i]!, tables[j]!)) out.add(tables[i]!.id).add(tables[j]!.id);
  return out;
}

/** The smallest zone the point stands in (the server derives tables' zones the same way). */
export function zoneAt(p: Point, elements: PlanElement[]): PlanElement | null {
  return (
    elements
      .filter((e) => e.kind === 'zone' && contains(e, p))
      .sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null
  );
}

/** Move the box so its centre stays inside the area. */
export function clampToArea<T extends Box>(b: T, width: number, height: number): T {
  return { ...b, x: Math.min(Math.max(b.x, 0), width), y: Math.min(Math.max(b.y, 0), height) };
}

/** How close (cm) a dragged item must come to another's centre line to line up with it. */
export const ALIGN_CM = 12;

/**
 * Line a dragged item up with the tables around it: its centre jumps to theirs when it is
 * close. Returns the point to use and the guide lines to draw (null = nothing to line up with).
 */
export function alignPoint(p: Point, others: readonly Point[], within = ALIGN_CM): Point & { guideX: number | null; guideY: number | null } {
  const nearest = (v: number, axis: 'x' | 'y') =>
    others.reduce<number | null>((best, o) => {
      const d = Math.abs(o[axis] - v);
      return d <= within && (best === null || d < Math.abs(best - v)) ? o[axis] : best;
    }, null);
  const guideX = nearest(p.x, 'x');
  const guideY = nearest(p.y, 'y');
  return { x: guideX ?? p.x, y: guideY ?? p.y, guideX, guideY };
}

/** A sensible table size for its seats: ~60 cm of edge per diner. */
export function defaultTableSize(shape: TableShape, seats: number): { w: number; h: number } {
  const n = Math.max(1, seats);
  if (shape === 'round') {
    const d = snap(Math.max(70, (n * 60) / Math.PI));
    return { w: d, h: d };
  }
  if (shape === 'booth') return { w: snap(Math.max(120, Math.ceil(n / 2) * 60)), h: 140 };
  return { w: snap(Math.max(70, Math.ceil(n / 2) * 60)), h: n <= 2 ? 70 : 80 };
}

/** "T11" after T1…T10 (numbers only count labels shaped like the prefix + digits). */
export function nextTableLabel(labels: string[], prefix = 'T'): string {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  const max = labels.reduce((m, l) => Math.max(m, Number(re.exec(l)?.[1] ?? 0)), 0);
  return `${prefix}${max + 1}`;
}

export const ELEMENT_DEFAULTS: Record<ElementKind, { w: number; h: number; label: string | null; color?: string }> = {
  zone: { w: 400, h: 300, label: 'โซนใหม่', color: '#e0f2fe' },
  wall: { w: 300, h: 12, label: null },
  door: { w: 90, h: 12, label: null },
  window: { w: 200, h: 12, label: null },
  counter: { w: 240, h: 70, label: 'เคาน์เตอร์' },
  kitchen: { w: 400, h: 250, label: 'ครัว' },
  bar: { w: 240, h: 80, label: 'บาร์' },
  restroom: { w: 200, h: 200, label: 'ห้องน้ำ' },
  stairs: { w: 120, h: 250, label: 'บันได' },
  plant: { w: 60, h: 60, label: null },
  label: { w: 200, h: 40, label: 'ข้อความ' },
  cashier: { w: 160, h: 70, label: 'แคชเชียร์' },
  buffet: { w: 300, h: 90, label: 'ไลน์บุฟเฟต์' },
  sofa: { w: 180, h: 80, label: null },
  pillar: { w: 40, h: 40, label: null },
  fridge: { w: 80, h: 70, label: 'ตู้เย็น' },
  sink: { w: 80, h: 60, label: 'อ่างล้างมือ' },
  screen: { w: 140, h: 15, label: 'ทีวี' },
  custom: { w: 100, h: 100, label: null },
};

// ---------------------------------------------------------------------------
// Editor state (undo/redo). Ids come from the caller so the reducer stays pure.
// ---------------------------------------------------------------------------

export interface EditorState {
  plan: Plan;
  selectedId: string | null;
  past: Plan[];
  future: Plan[];
  /** Changed since the last load or save. */
  dirty: boolean;
}

export type EditorAction =
  | { type: 'load'; plan: Plan }
  | { type: 'saved' }
  | { type: 'select'; id: string | null }
  | { type: 'addTable'; id: string; shape: TableShape; seats: number; at: Point; label?: string }
  | { type: 'addElement'; id: string; kind: Exclude<ElementKind, 'custom'>; at: Point }
  | { type: 'addAsset'; id: string; asset: { id: string; w: number; h: number }; at: Point }
  /** Start of a drag/resize: one undo step for the whole gesture. */
  | { type: 'gestureStart' }
  | { type: 'moveTo'; id: string; x: number; y: number }
  | { type: 'resize'; id: string; w: number; h: number }
  | { type: 'rotateTo'; id: string; rotation: number }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'rotate'; by: number }
  | { type: 'patchTable'; id: string; patch: Partial<Omit<PlanTable, 'id'>> }
  | { type: 'patchElement'; id: string; patch: Partial<Omit<PlanElement, 'id'>> }
  | { type: 'patchArea'; patch: Partial<Pick<Plan, 'name' | 'width' | 'height'>> }
  | { type: 'duplicate'; newId: string; label?: string }
  | { type: 'remove' }
  /** The table no longer exists (deleted on the server): gone from the drawing and its history. */
  | { type: 'forgetTable'; id: string }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY = 100;

export const initialEditor = (plan: Plan): EditorState => ({ plan, selectedId: null, past: [], future: [], dirty: false });

/** Apply `fn` to whichever item has `id`, keeping its centre inside the area. */
function mapItem(plan: Plan, id: string, fn: <T extends Box>(b: T) => T): Plan {
  const clamp = <T extends Box>(b: T) => clampToArea(fn(b), plan.width, plan.height);
  return {
    ...plan,
    tables: plan.tables.map((t) => (t.id === id ? clamp(t) : t)),
    elements: plan.elements.map((e) => (e.id === id ? clamp(e) : e)),
  };
}

const findItem = (plan: Plan, id: string | null): PlanTable | PlanElement | undefined =>
  id === null ? undefined : (plan.tables.find((t) => t.id === id) ?? plan.elements.find((e) => e.id === id));

export function editorReducer(s: EditorState, a: EditorAction): EditorState {
  // Changes that become an undo step.
  const commit = (plan: Plan, selectedId = s.selectedId): EditorState => ({
    plan,
    selectedId,
    past: [...s.past, s.plan].slice(-HISTORY),
    future: [],
    dirty: true,
  });
  // Changes inside a gesture (the step was recorded at gestureStart).
  const live = (plan: Plan): EditorState => ({ ...s, plan, dirty: true });

  switch (a.type) {
    case 'load':
      return initialEditor(a.plan);
    case 'saved':
      return { ...s, dirty: false };
    case 'select':
      return { ...s, selectedId: a.id };
    case 'addTable': {
      const size = defaultTableSize(a.shape, a.seats);
      const table: PlanTable = clampToArea(
        { id: a.id, label: a.label ?? nextTableLabel(s.plan.tables.map((t) => t.label)), seats: a.seats, shape: a.shape,
          x: snap(a.at.x), y: snap(a.at.y), rotation: 0, ...size },
        s.plan.width, s.plan.height,
      );
      return commit({ ...s.plan, tables: [...s.plan.tables, table] }, a.id);
    }
    case 'addElement': {
      const d = ELEMENT_DEFAULTS[a.kind];
      const el: PlanElement = clampToArea(
        { id: a.id, kind: a.kind, label: d.label, color: d.color ?? null, assetId: null, x: snap(a.at.x), y: snap(a.at.y), w: d.w, h: d.h, rotation: 0 },
        s.plan.width, s.plan.height,
      );
      // Zones go under everything else.
      const elements = a.kind === 'zone' ? [el, ...s.plan.elements] : [...s.plan.elements, el];
      return commit({ ...s.plan, elements }, a.id);
    }
    case 'addAsset': {
      const el: PlanElement = clampToArea(
        { id: a.id, kind: 'custom', assetId: a.asset.id, label: null, color: null, x: snap(a.at.x), y: snap(a.at.y), w: a.asset.w, h: a.asset.h, rotation: 0 },
        s.plan.width, s.plan.height,
      );
      return commit({ ...s.plan, elements: [...s.plan.elements, el] }, a.id);
    }
    case 'gestureStart':
      return { ...s, past: [...s.past, s.plan].slice(-HISTORY), future: [] };
    case 'moveTo':
      return live(mapItem(s.plan, a.id, (b) => ({ ...b, x: snap(a.x), y: snap(a.y) })));
    case 'resize': {
      const min = s.plan.tables.some((t) => t.id === a.id) ? MIN_TABLE_CM : 5;
      return live(mapItem(s.plan, a.id, (b) => ({ ...b, w: Math.max(min, snap(a.w)), h: Math.max(min, snap(a.h)) })));
    }
    case 'rotateTo':
      return live(mapItem(s.plan, a.id, (b) => ({ ...b, rotation: normRotation(snap(a.rotation, 15)) })));
    case 'nudge':
      if (!findItem(s.plan, s.selectedId)) return s;
      return commit(mapItem(s.plan, s.selectedId!, (b) => ({ ...b, x: b.x + a.dx, y: b.y + a.dy })));
    case 'rotate':
      if (!findItem(s.plan, s.selectedId)) return s;
      return commit(mapItem(s.plan, s.selectedId!, (b) => ({ ...b, rotation: normRotation(b.rotation + a.by) })));
    case 'patchTable':
      return commit({
        ...s.plan,
        tables: s.plan.tables.map((t) => (t.id === a.id ? clampToArea({ ...t, ...a.patch }, s.plan.width, s.plan.height) : t)),
      });
    case 'patchElement':
      return commit({
        ...s.plan,
        elements: s.plan.elements.map((e) => (e.id === a.id ? clampToArea({ ...e, ...a.patch }, s.plan.width, s.plan.height) : e)),
      });
    case 'patchArea': {
      const plan = { ...s.plan, ...a.patch };
      return commit({
        ...plan,
        tables: plan.tables.map((t) => clampToArea(t, plan.width, plan.height)),
        elements: plan.elements.map((e) => clampToArea(e, plan.width, plan.height)),
      });
    }
    case 'duplicate': {
      const item = findItem(s.plan, s.selectedId);
      if (!item) return s;
      const offset = { x: item.x + 40, y: item.y + 40 };
      if ('seats' in item) {
        const label = a.label ?? nextTableLabel(s.plan.tables.map((t) => t.label));
        const copy = clampToArea({ ...item, ...offset, id: a.newId, label }, s.plan.width, s.plan.height);
        return commit({ ...s.plan, tables: [...s.plan.tables, copy] }, a.newId);
      }
      const copy = clampToArea({ ...item, ...offset, id: a.newId }, s.plan.width, s.plan.height);
      return commit({ ...s.plan, elements: [...s.plan.elements, copy] }, a.newId);
    }
    case 'remove':
      if (!findItem(s.plan, s.selectedId)) return s;
      return commit(
        {
          ...s.plan,
          tables: s.plan.tables.filter((t) => t.id !== s.selectedId),
          elements: s.plan.elements.filter((e) => e.id !== s.selectedId),
        },
        null,
      );
    case 'forgetTable': {
      const without = (p: Plan): Plan => ({ ...p, tables: p.tables.filter((t) => t.id !== a.id) });
      return { ...s, plan: without(s.plan), past: s.past.map(without), future: s.future.map(without),
               selectedId: s.selectedId === a.id ? null : s.selectedId };
    }
    case 'undo': {
      const prev = s.past.at(-1);
      if (!prev) return s;
      return { plan: prev, selectedId: findItem(prev, s.selectedId) ? s.selectedId : null,
               past: s.past.slice(0, -1), future: [s.plan, ...s.future], dirty: true };
    }
    case 'redo': {
      const [next, ...rest] = s.future;
      if (!next) return s;
      return { plan: next, selectedId: findItem(next, s.selectedId) ? s.selectedId : null,
               past: [...s.past, s.plan], future: rest, dirty: true };
    }
  }
}
