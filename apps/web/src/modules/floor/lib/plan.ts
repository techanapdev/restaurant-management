import type { PlanTable } from "@rm/restaurant";
import type { FloorTable } from "../schema";

/** The table as drawn on its area, or null when it isn't placed yet. */
export function placedTable(t: FloorTable): PlanTable | null {
  const l = t.layout;
  if (!t.areaId || l.x === undefined || l.y === undefined || !l.w || !l.h) return null;
  return { id: t.id, label: t.label, seats: t.seats, shape: l.shape ?? "rect", x: l.x, y: l.y, w: l.w, h: l.h, rotation: l.rotation ?? 0 };
}
