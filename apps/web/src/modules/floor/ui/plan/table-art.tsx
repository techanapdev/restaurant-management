import type { PlanTable } from "@rm/restaurant";

/** How a table is coloured on the plan. */
export type TableTone = "free" | "occupied" | "ending" | "overdue" | "billing";

/** Free tables stay white so the ones in use stand out. */
export const TONES: Record<TableTone, { fill: string; stroke: string; text: string; chair: string }> = {
  free: { fill: "#ffffff", stroke: "#c2c7c3", text: "#383e3a", chair: "#dde0dd" },
  occupied: { fill: "#cfe4d6", stroke: "#cfe4d6", text: "#0b3620", chair: "#9cc4aa" },
  ending: { fill: "#fbe0a8", stroke: "#fbe0a8", text: "#5f3d00", chair: "#e8c071" },
  overdue: { fill: "#f7cdc8", stroke: "#f7cdc8", text: "#7a1710", chair: "#e39d95" },
  billing: { fill: "#383e3a", stroke: "#383e3a", text: "#ffffff", chair: "#9aa29d" },
};

interface Seat { x: number; y: number; turn: number }

/** Where the chairs stand around a table (its own, unrotated frame). */
function seats(t: Pick<PlanTable, "shape" | "seats" | "w" | "h">): Seat[] {
  const n = Math.min(t.seats, 16);
  if (t.shape === "booth") return []; // the bench is drawn instead
  if (t.shape === "round") {
    const r = t.w / 2 + 15;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, turn: (a * 180) / Math.PI + 90 };
    });
  }
  const top = Math.ceil(n / 2);
  const row = (count: number, y: number) =>
    Array.from({ length: count }, (_, i) => ({ x: -t.w / 2 + (t.w * (i + 0.5)) / count, y, turn: 0 }));
  return [...row(top, -t.h / 2 - 15), ...row(n - top, t.h / 2 + 15)];
}

/** A table and its chairs from above, centred on 0,0 and not rotated. */
export function TableArt({ table: t, tone = "free", warn }: {
  table: Pick<PlanTable, "shape" | "seats" | "w" | "h">;
  tone?: TableTone;
  /** Red dashed outline (it overlaps another table). */
  warn?: boolean;
}) {
  const c = TONES[tone];
  const edge = { fill: c.fill, stroke: warn ? "#c2321f" : c.stroke, strokeWidth: 3, strokeDasharray: warn ? "9 6" : undefined };
  const bench = Math.min(34, t.h * 0.28);
  return (
    <>
      {seats(t).map((s, i) => (
        <rect key={i} x={-17} y={-6} width={34} height={12} rx={6} fill={c.chair} transform={`translate(${s.x} ${s.y}) rotate(${s.turn})`} />
      ))}
      {t.shape === "round" ? (
        <ellipse className="body" rx={t.w / 2} ry={t.h / 2} {...edge} />
      ) : t.shape === "booth" ? (
        <>
          <rect x={-t.w / 2} y={-t.h / 2} width={t.w} height={bench} rx={10} fill={c.chair} />
          <rect x={-t.w / 2} y={t.h / 2 - bench} width={t.w} height={bench} rx={10} fill={c.chair} />
          <rect className="body" x={-t.w / 2 + 6} y={-t.h / 2 + bench + 5} width={t.w - 12} height={t.h - bench * 2 - 10} rx={8} {...edge} />
        </>
      ) : (
        <rect className="body" x={-t.w / 2} y={-t.h / 2} width={t.w} height={t.h} rx={12} {...edge} />
      )}
    </>
  );
}
