import { shopTime } from "@rm/restaurant";
import { fullDay } from "../lib/labels";
import type { ComingShift } from "../schema";

const dayOf = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);

/** Someone's next shifts, soonest first. */
export function ComingShifts({ shifts }: { shifts: ComingShift[] }) {
  if (shifts.length === 0) return <p className="text-sm text-stone-600">ยังไม่มีกะใน 2 สัปดาห์นี้</p>;
  return (
    <ul className="divide-y divide-stone-100">
      {shifts.map((s) => (
        <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
          <span className="font-medium text-stone-900">{fullDay(dayOf(s.startsAt))}</span>
          <span className="tabular-nums text-stone-900">{shopTime(s.startsAt)}–{shopTime(s.endsAt)}</span>
          <span className="w-full text-sm text-stone-600">
            {[s.branch, s.breakMinutes > 0 && `พัก ${s.breakMinutes} น.`, s.note].filter(Boolean).join(" · ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
