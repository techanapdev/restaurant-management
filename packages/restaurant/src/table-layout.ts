import { defaultTableSize, nextTableLabel, type PlanElement, type PlanTable, type TableShape } from './floor-plan';

/**
 * Lays tables out in rows, with room to pull out chairs and walk between them, from nothing more than
 * "six tables for four and four for two". A start to move around in the floor editor, not an architect's drawing.
 */
export interface TableWish { count: number; seats: number; shape?: TableShape }
export interface LaidOut { width: number; height: number; tables: Omit<PlanTable, 'id'>[]; elements: Omit<PlanElement, 'id'>[] }

/** From a table's edge to the wall, and between two tables: chairs on both sides and a person passing. */
const WALL_CM = 80;
const AISLE_CM = 130;
const SERVICE_CM = 200;

export function layOutTables(wishes: readonly TableWish[], room: { width?: number; height?: number; kitchen?: boolean; cashier?: boolean; labels?: readonly string[] } = {}): LaidOut | { fits: number; of: number } {
  const sizes = wishes.flatMap((w) => Array.from({ length: w.count }, () => ({ seats: w.seats, shape: w.shape ?? 'rect', ...defaultTableSize(w.shape ?? 'rect', w.seats) })));
  // Without a room, one a little wider than deep.
  const floor = sizes.reduce((n, s) => n + (s.w + AISLE_CM) * (s.h + AISLE_CM), 0);
  const widest = Math.max(0, ...sizes.map((s) => s.w));
  const width = room.width ?? Math.max(500, widest + 2 * WALL_CM, Math.ceil(Math.sqrt(floor * 1.4) / 50) * 50);
  const top = room.kitchen || room.cashier ? SERVICE_CM : 0;

  const labels = [...(room.labels ?? [])];
  const tables: LaidOut['tables'] = [];
  let x = WALL_CM;
  let y = top + WALL_CM;
  let deep = 0;
  for (const s of sizes) {
    if (x > WALL_CM && x + s.w > width - WALL_CM) {
      x = WALL_CM;
      y += deep + AISLE_CM;
      deep = 0;
    }
    if (x + s.w > width - WALL_CM || (room.height !== undefined && y + s.h > room.height - WALL_CM)) return { fits: tables.length, of: sizes.length };
    const label = nextTableLabel(labels);
    labels.push(label);
    tables.push({ label, seats: s.seats, shape: s.shape, x: Math.round(x + s.w / 2), y: Math.round(y + s.h / 2), w: s.w, h: s.h, rotation: 0 });
    x += s.w + AISLE_CM;
    deep = Math.max(deep, s.h);
  }
  const height = room.height ?? Math.max(400, y + deep + WALL_CM);
  const elements: LaidOut['elements'] = [];
  const kitchenWidth = room.kitchen ? Math.round(width * (room.cashier ? 0.6 : 1)) : 0;
  if (room.kitchen) elements.push({ kind: 'kitchen', assetId: null, label: 'ครัว', color: null, x: Math.round(kitchenWidth / 2), y: 80, w: kitchenWidth, h: 160, rotation: 0 });
  if (room.cashier) elements.push({ kind: 'cashier', assetId: null, label: 'แคชเชียร์', color: null, x: Math.round(width - 100), y: 110, w: 160, h: 70, rotation: 0 });
  return { width, height, tables, elements };
}
