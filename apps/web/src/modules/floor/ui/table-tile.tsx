import { sessionClock } from "@rm/restaurant";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import type { FloorSession, FloorTable } from "../schema";

export interface TableTileProps {
  table: FloorTable;
  session: FloorSession | undefined;
  now: Date;
  /** Highlighted: part of the selection or of the selected party. */
  selected: boolean;
  /** Dimmed: not a valid target in the current mode. */
  disabled: boolean;
  onTap: (table: FloorTable) => void;
  /** "HH:MM" of a booking on this table soon. */
  bookedAt?: string;
  /** QR orders of this party waiting for staff to take them. */
  waitingOrders?: number;
}

export function TableTile({ table, session, now, selected, disabled, onTap, bookedAt, waitingOrders = 0 }: TableTileProps) {
  const clock = session ? sessionClock(session.openedAt, session.dueAt, now) : null;
  const guests = session ? session.guestsAdult + session.guestsChild : 0;

  return (
    <button
      type="button"
      onClick={() => onTap(table)}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`โต๊ะ ${table.label} ${session ? `มีลูกค้า ${guests} คน` : "ว่าง"}${bookedAt ? ` จองไว้ ${bookedAt}` : ""}${waitingOrders ? ` รอรับออร์เดอร์ ${waitingOrders}` : ""}`}
      className={cn(
        "flex h-28 w-full flex-col justify-between rounded-lg border p-3 text-left",
        session ? "border-brand-100 bg-brand-100" : "border-stone-300 bg-white",
        clock?.state === "ending" && "border-amber-200 bg-amber-100",
        clock?.state === "overdue" && "border-red-200 bg-red-100",
        selected && "outline-3 outline-offset-1 outline-brand-600",
        disabled && "opacity-40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xl font-semibold">{table.label}</span>
        {session?.status === "billing" && waitingOrders === 0 && (
          <span className="rounded-md bg-stone-900 px-2 py-0.5 text-xs font-medium text-white">เช็กบิล</span>
        )}
        {!session && bookedAt && (
          <span className="rounded-md bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">จอง {bookedAt}</span>
        )}
        {waitingOrders > 0 && (
          <span className="rounded-md bg-amber-600 px-2 py-0.5 text-xs font-medium text-white">รอรับ {waitingOrders}</span>
        )}
        {session && session.status !== "billing" && waitingOrders === 0 && session.readyCount > 0 && (
          <span className="rounded-md bg-brand-700 px-2 py-0.5 text-xs font-medium text-white">พร้อมเสิร์ฟ {session.readyCount}</span>
        )}
      </div>
      {session && clock ? (
        <div className="space-y-0.5 text-sm text-stone-700">
          <div className="flex justify-between">
            <span>{guests} คน{session.tableIds.length > 1 ? ` · ${session.label}` : ""}</span>
            <span className="tabular-nums">{thb(session.amount)}</span>
          </div>
          <div className={cn("tabular-nums", clock.state !== "ok" && "font-semibold text-red-700")}>
            {clock.remainingMinutes === null
              ? `นั่ง ${clock.seatedMinutes} นาที`
              : clock.remainingMinutes >= 0
                ? `${session.buffetName ?? "บุฟเฟต์"} · เหลือ ${clock.remainingMinutes} นาที`
                : `เกินเวลา ${-clock.remainingMinutes} นาที`}
          </div>
        </div>
      ) : (
        <span className="text-sm text-stone-500">ว่าง · {table.seats} ที่นั่ง</span>
      )}
    </button>
  );
}
