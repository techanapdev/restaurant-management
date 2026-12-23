import { sessionClock } from "@rm/restaurant";
import { num } from "@/lib/format";
import { placedTable } from "../../lib/plan";
import type { FloorArea, FloorSession, FloorTable } from "../../schema";
import { FloorPlanCanvas, type CanvasTable, type TableTone } from "./floor-plan-canvas";

export interface LiveFloorPlanProps {
  area: FloorArea;
  tables: FloorTable[];
  sessions: Map<string, FloorSession>;
  now: Date;
  isSelected: (table: FloorTable) => boolean;
  isDisabled: (table: FloorTable) => boolean;
  onTap: (table: FloorTable) => void;
  /** Free tables booked soon: table id → "HH:MM". */
  bookedAt?: ReadonlyMap<string, string>;
}

/** The area drawn to scale with each table's live status (same taps as the grid). */
export function LiveFloorPlan({ area, tables, sessions, now, isSelected, isDisabled, onTap, bookedAt }: LiveFloorPlanProps) {
  const byId = new Map(tables.map((t) => [t.id, t]));
  const drawn: CanvasTable[] = tables.flatMap((t) => {
    const placed = t.areaId === area.id ? placedTable(t) : null;
    if (!placed) return [];
    const session = t.sessionId ? sessions.get(t.sessionId) : undefined;
    const clock = session ? sessionClock(session.openedAt, session.dueAt, now) : null;
    const tone: TableTone = !session ? "free"
      : session.status === "billing" ? "billing"
      : clock?.state === "overdue" ? "overdue"
      : clock?.state === "ending" ? "ending"
      : "occupied";
    const guests = session ? session.guestsAdult + session.guestsChild : 0;
    const booked = bookedAt?.get(t.id);
    const caption = !session ? (booked ? `จอง ${booked}` : `${t.seats} ที่`)
      : session.status === "billing" ? "เช็กบิล"
      : clock?.remainingMinutes != null ? (clock.remainingMinutes >= 0 ? `เหลือ ${clock.remainingMinutes} น.` : `เกิน ${-clock.remainingMinutes} น.`)
      : `${guests} คน ฿${num(Math.round(session.amount))}`;
    return [{
      ...placed, tone, caption,
      badge: session && session.status !== "billing" && session.readyCount > 0 ? `พร้อมเสิร์ฟ ${session.readyCount}` : undefined,
      selected: isSelected(t),
      dimmed: isDisabled(t),
    }];
  });

  return (
    <FloorPlanCanvas
      aria-label={`ผัง ${area.name}`}
      width={area.width}
      height={area.height}
      elements={area.elements}
      tables={drawn}
      onTableActivate={(id) => {
        const t = byId.get(id);
        if (t && !isDisabled(t)) onTap(t);
      }}
    />
  );
}
