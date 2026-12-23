import type { FloorSession, FloorTable } from "../schema";
import { toneOf } from "./plan/live-floor-plan";
import { TONES, type TableTone } from "./plan/table-art";

const NAMES: Record<TableTone, string> = {
  free: "ว่าง", occupied: "มีลูกค้า", ending: "ใกล้หมดเวลา", overdue: "เกินเวลา", billing: "กำลังเช็กบิล",
};

/** Table counts by state; doubles as the colour key of the plan. */
export function FloorSummary({ tables, sessions, now }: { tables: FloorTable[]; sessions: Map<string, FloorSession>; now: Date }) {
  const count = new Map<TableTone, number>();
  for (const t of tables) {
    const tone = toneOf(t.sessionId ? sessions.get(t.sessionId) : undefined, now);
    count.set(tone, (count.get(tone) ?? 0) + 1);
  }
  return (
    <ul aria-label="สถานะโต๊ะ" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600">
      {(Object.keys(NAMES) as TableTone[]).filter((k) => k === "free" || k === "occupied" || count.has(k)).map((k) => (
        <li key={k} className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[4px] border" style={{ backgroundColor: TONES[k].fill, borderColor: TONES[k].stroke }} />
          {NAMES[k]} <span className="font-medium tabular-nums text-stone-900">{count.get(k) ?? 0}</span>
        </li>
      ))}
    </ul>
  );
}
