import { attendance, hoursText, shopTime, type PlannedShift, type TimeEntry } from "@rm/restaurant";
import { Badge, Icon } from "@/components/ui";
import { attendanceLabel, fullDay } from "../lib/labels";
import type { ShiftStaff } from "../schema";

const HIT = "block min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-brand-600";

export interface CellActions {
  onShift: (person: ShiftStaff, day: string, shift: PlannedShift | null) => void;
  onEntry: (person: ShiftStaff, day: string, entry: TimeEntry | null, shift: PlannedShift | null) => void;
}

/** One person's day: planned shifts, and the hours worked under them. */
export function DayCell({ person, day, shifts, entries, now, onShift, onEntry }: CellActions & {
  person: ShiftStaff;
  day: string;
  shifts: PlannedShift[];
  entries: TimeEntry[];
  now: number;
}) {
  return (
    <div className="space-y-1">
      {shifts.map((s) => {
        const label = attendanceLabel(attendance(s, entries, now));
        const absent = label && !entries.some((e) => e.shiftId === s.id);
        return (
          <div key={s.id}>
            <button type="button" className={`${HIT} bg-brand-50 text-brand-900 hover:bg-brand-100`} onClick={() => onShift(person, day, s)}>
              <span className="font-medium tabular-nums">{shopTime(s.startsAt)}–{shopTime(s.endsAt)}</span>
              {s.note && <span className="block truncate text-xs">{s.note}</span>}
            </button>
            {label && (absent && person.editable ? (
              <button type="button" className={`${HIT} hover:bg-stone-100`} onClick={() => onEntry(person, day, null, s)} aria-label={`${label.text} ใส่เวลางานของ ${person.name}`}>
                <Badge tone={label.tone} dot>{label.text}</Badge>
              </button>
            ) : <p className="px-2 py-1.5"><Badge tone={label.tone} dot>{label.text}</Badge></p>)}
          </div>
        );
      })}
      {entries.map((e) => {
        const text = (
          <>
            <span className="tabular-nums">{shopTime(e.clockIn)}–{e.clockOut ? shopTime(e.clockOut) : e.missedOut ? "?" : "ตอนนี้"}</span>
            <span className="block text-xs text-stone-600">{e.missedOut ? "ใส่เวลาออก" : hoursText(e.minutes)}{e.editReason && " · แก้แล้ว"}</span>
          </>
        );
        return person.editable && (e.clockOut || e.missedOut)
          ? <button key={e.id} type="button" className={`${HIT} text-stone-700 hover:bg-stone-100`} aria-label={`แก้เวลางานของ ${person.name} ${fullDay(day)}`} onClick={() => onEntry(person, day, e, shifts.find((s) => s.id === e.shiftId) ?? null)}>{text}</button>
          : <div key={e.id} className="px-2 py-1.5 text-sm text-stone-700">{text}</div>;
      })}
      {shifts.length === 0 && (
        <button type="button" onClick={() => onShift(person, day, null)} aria-label={`เพิ่มกะ ${person.name} ${fullDay(day)}`}
          className="grid h-11 w-full place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-2 focus-visible:outline-brand-600">
          <Icon name="plus" size={16} />
        </button>
      )}
    </div>
  );
}
