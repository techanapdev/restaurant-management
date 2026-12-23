"use client";
import { Badge, Button, DropdownMenu, EmptyState, Icon, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { STATUS_LABEL, clock } from "../constants";
import type { Reservation } from "../schema";

const TONE = { booked: "info", seated: "success", cancelled: "neutral", no_show: "danger" } as const;

export interface ReservationActions {
  onSeat: (r: Reservation) => void;
  onCancel: (r: Reservation) => void;
  onNoShow: (r: Reservation) => void;
}

/** A day's bookings, earliest first, with seat / cancel / no-show for the ones still expected. */
export function ReservationList({ reservations, now, graceMinutes, busy, actions, showDate }: {
  reservations: Reservation[] | null;
  now: Date;
  graceMinutes: number;
  busy: boolean;
  actions: ReservationActions | null;
  /** Owner list spans days: show the date next to the time. */
  showDate?: boolean;
}) {
  if (!reservations) {
    return <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>;
  }
  if (reservations.length === 0) {
    return <EmptyState title="ยังไม่มีการจอง" icon="clock">การจองจากลิงก์ของร้านและที่พนักงานรับทางโทรศัพท์จะขึ้นที่นี่</EmptyState>;
  }
  const date = (iso: string) => new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }).format(new Date(iso));

  return (
    <ul className="divide-y divide-stone-100 rounded-xl bg-white ring-1 ring-stone-200">
      {reservations.map((r) => {
        const start = new Date(r.startsAt);
        const late = r.status === "booked" && now.getTime() > start.getTime() + graceMinutes * 60_000;
        const soon = r.status === "booked" && !late && start.getTime() - now.getTime() < 30 * 60_000;
        return (
          <li key={r.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", r.status !== "booked" && r.status !== "seated" && "opacity-60")}>
            <div className="w-16 shrink-0">
              <p className="text-lg font-semibold tabular-nums text-stone-900">{clock(r.startsAt)}</p>
              {showDate && <p className="text-xs text-stone-500">{date(r.startsAt)}</p>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-stone-900">{r.name ?? "—"}</span>
                <span className="text-sm text-stone-600">{r.party} คน</span>
                <Badge tone={late ? "warn" : TONE[r.status]}>{late ? "เลยเวลาแล้ว" : soon ? "ใกล้ถึงเวลา" : STATUS_LABEL[r.status]}</Badge>
                {r.source === "online" && <Badge tone="brand">ออนไลน์</Badge>}
              </p>
              <p className="text-sm text-stone-500">
                {[r.tables.length ? `โต๊ะ ${r.tables.map((t) => t.label).join(", ")}` : null, r.area && `โซน ${r.area}`,
                  r.phone && <a key="tel" href={`tel:${r.phone}`} className="underline">{r.phone}</a>]
                  .filter(Boolean).flatMap((x, i) => (i ? [" · ", x] : [x]))}
              </p>
              {r.note && <p className="text-sm text-stone-600">“{r.note}”</p>}
            </div>
            {actions && r.status === "booked" && (
              <div className="flex items-center gap-2">
                <Button size="sm" disabled={busy} onClick={() => actions.onSeat(r)}>ลูกค้ามาแล้ว</Button>
                <DropdownMenu trigger={<Icon name="more" size={18} />} triggerClassName="grid size-9 place-items-center rounded-lg ring-1 ring-stone-300 hover:bg-stone-100"
                  label={`ตัวเลือกการจองของ ${r.name ?? ""}`} items={[
                  { label: "ยกเลิกการจอง", onSelect: () => actions.onCancel(r), tone: "danger" },
                  { label: "ไม่มาตามนัด", onSelect: () => actions.onNoShow(r), disabled: !late },
                ]} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
