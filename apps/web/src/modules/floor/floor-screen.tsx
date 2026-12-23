"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { IDLE, floorTap, type FloorMode } from "@rm/restaurant";
import { Button, ErrorNotice, LiveBadge, PillTabs, Skeleton } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import * as floorApi from "./api-client";
import { useFloor } from "./hooks/use-floor";
import type { FloorTable } from "./schema";
import { CounterStrip } from "./ui/counter-strip";
import { FloorGrid } from "./ui/floor-grid";
import { LiveFloorPlan } from "./ui/plan/live-floor-plan";
import { placedTable } from "./lib/plan";
import { QrDialog } from "./ui/qr-dialog";
import { bkkDate, clock } from "@/modules/reservations/constants";
import { useDayReservations } from "@/modules/reservations/hooks/use-day-reservations";
import { ReservationsDialog } from "@/modules/reservations/ui/reservations-dialog";
import { SeatDialog } from "./ui/seat-dialog";
import { SessionPanel } from "./ui/session-panel";

const HINTS: Record<Exclude<FloorMode["kind"], "idle">, string> = {
  seat: "เลือกโต๊ะว่างที่จะนั่งด้วยกัน แล้วกด “เปิดโต๊ะ”",
  add: "แตะโต๊ะว่างที่จะเพิ่มให้กลุ่มนี้",
  merge: "แตะโต๊ะที่จะรวมเข้ามา (ออร์เดอร์และลูกค้าจะย้ายมาด้วย)",
};

/** Container for the floor plan: who sits where, seat / merge / add / close. */
export function FloorScreen({ tenantId, branchId, canEditLayout }: {
  tenantId: string;
  branchId: string;
  /** Show the link to the floor plan editor (table.manage). */
  canEditLayout: boolean;
}) {
  const { floor, sessions, error, live, busy, run, reload, dismissError } = useFloor(branchId);
  const nowMs = useNow();
  const now = new Date(nowMs);
  const [mode, setMode] = useState<FloorMode>(IDLE);
  const [seating, setSeating] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  // Which area's plan to show; "list" = the plain grid of all tables.
  const [view, setView] = useState<string | null>(null);
  const [bookings, setBookings] = useState(false);
  const { day } = useDayReservations(branchId, bkkDate(now));
  // Free tables with a booking starting within 3 hours (or late but still expected) show its time.
  const soon = useMemo(() => {
    const out = new Map<string, string>();
    const at = nowMs;
    for (const r of day?.reservations ?? []) {
      const start = new Date(r.startsAt).getTime();
      if (r.status !== "booked" || start - at > 3 * 3_600_000 || new Date(r.endsAt).getTime() < at) continue;
      for (const t of r.tables) if (!out.has(t.id)) out.set(t.id, clock(r.startsAt));
    }
    return out;
  }, [day, nowMs]);
  const waiting = day?.reservations.filter((r) => r.status === "booked").length ?? 0;

  if (!floor) {
    return error ? <div className="m-6"><ErrorNotice message={error} onRetry={reload} /></div> : <Skeleton className="m-6 h-[70vh]" />;
  }

  const tableById = new Map(floor.tables.map((t) => [t.id, t]));
  const selected = mode.kind === "idle" && mode.selectedSessionId ? sessions.get(mode.selectedSessionId) : undefined;
  const posHref = (s: { id: string; label: string }) =>
    `/t/${tenantId}/b/${branchId}/pos?session=${s.id}&table=${encodeURIComponent(s.label)}`;

  function tap(table: FloorTable) {
    const next = floorTap(mode, table);
    setMode(next.mode);
    const cmd = next.command;
    if (cmd?.kind === "addTable") void run(() => floorApi.addTable(cmd.sessionId, cmd.tableId));
    if (cmd?.kind === "merge") void run(() => floorApi.mergeSessions(cmd.targetId, cmd.sourceId));
  }

  const isSelected = (t: FloorTable) =>
    mode.kind === "seat" ? mode.tableIds.includes(t.id)
    : mode.kind === "idle" ? t.sessionId !== null && t.sessionId === mode.selectedSessionId
    : mode.kind === "add" ? t.sessionId === mode.sessionId
    : t.sessionId === mode.targetId;
  const isDisabled = (t: FloorTable) =>
    (mode.kind === "seat" || mode.kind === "add") ? t.sessionId !== null
    : mode.kind === "merge" ? t.sessionId === null || t.sessionId === mode.targetId
    : false;

  const areas = floor.areas;
  const currentView = view ?? areas[0]?.id ?? "list";
  const area = areas.find((a) => a.id === currentView);
  const unplaced = floor.tables.filter((t) => !placedTable(t));

  const seatTables = mode.kind === "seat" ? mode.tableIds.flatMap((id) => tableById.get(id) ?? []) : [];

  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-1">
      <section className="flex min-h-0 flex-col gap-4 overflow-hidden p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold">{floor.branchName} · ผังโต๊ะ</h1>
          <div className="flex items-center gap-3">
            <span className="text-sm text-stone-500">{floor.tables.filter((t) => t.sessionId).length}/{floor.tables.length} โต๊ะมีลูกค้า</span>
            <LiveBadge state={live} />
            <Button variant="secondary" size="sm" onClick={() => setBookings(true)}>
              การจอง{waiting > 0 && <span className="rounded-full bg-sky-100 px-1.5 text-xs font-semibold text-sky-800">{waiting}</span>}
            </Button>
            {canEditLayout && (
              <Link href={`/t/${tenantId}/b/${branchId}/floor/layout`} className="rounded-lg px-3 py-1.5 text-sm text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">แก้ผังร้าน</Link>
            )}
            <Link href={`/t/${tenantId}/b/${branchId}/pos`} className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-800">POS กลับบ้าน</Link>
          </div>
        </header>

        {error && <ErrorNotice message={error} onRetry={dismissError} />}

        {mode.kind !== "idle" && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-900 px-4 py-3 text-white">
            <span>{HINTS[mode.kind]}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setMode(IDLE)}>ยกเลิก</Button>
              {mode.kind === "seat" && (
                <Button size="sm" onClick={() => setSeating(true)}>เปิดโต๊ะ ({mode.tableIds.length})</Button>
              )}
            </div>
          </div>
        )}

        {areas.length > 0 && (
          <PillTabs
            label="พื้นที่"
            options={[...areas.map((a) => ({ value: a.id, label: a.name })), { value: "list", label: "รายการโต๊ะ" }]}
            value={currentView}
            onChange={setView}
          />
        )}

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-4">
          <CounterStrip
            sessions={floor.sessions.filter((s) => s.tableIds.length === 0)}
            checkoutHref={(s) => `/t/${tenantId}/b/${branchId}/checkout/${s.id}?bill=1`}
          />
          {area ? (
            <>
              <div className="h-[min(70vh,calc(100dvh-14rem))] rounded-xl bg-white p-2 ring-1 ring-stone-200">
                <LiveFloorPlan area={area} tables={floor.tables} sessions={sessions} now={now}
                  isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} />
              </div>
              {unplaced.length > 0 && (
                <section aria-label="ยังไม่ได้วางในผัง">
                  <h2 className="mb-2 text-sm font-medium text-stone-500">ยังไม่ได้วางในผัง</h2>
                  <FloorGrid tables={unplaced} sessions={sessions} now={now} isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} />
                </section>
              )}
            </>
          ) : (
            <FloorGrid tables={floor.tables} sessions={sessions} now={now} isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} />
          )}
        </div>
      </section>

      {selected ? (
        <SessionPanel
          key={selected.id}
          session={selected}
          posHref={posHref(selected)}
          checkoutHref={`/t/${tenantId}/b/${branchId}/checkout/${selected.id}`}
          now={now}
          busy={busy}
          onAddTable={() => setMode({ kind: "add", sessionId: selected.id })}
          onMerge={() => setMode({ kind: "merge", targetId: selected.id })}
          onShowQr={() => setQrFor(selected.id)}
          onSaveGuests={(body) => void run(() => floorApi.updateGuests(selected.id, body))}
          onClose={() => void run(() => floorApi.closeSession(selected.id)).then((r) => r && setMode(IDLE))}
          onDismiss={() => setMode(IDLE)}
        />
      ) : (
        <aside className="hidden items-center justify-center bg-white p-6 text-center text-stone-400 lg:flex">
          แตะโต๊ะว่างเพื่อเปิดโต๊ะ หรือแตะโต๊ะที่มีลูกค้าเพื่อดูรายละเอียด
        </aside>
      )}

      {seating && mode.kind === "seat" && (
        <SeatDialog
          open
          tableLabels={seatTables.map((t) => t.label)}
          packages={floor.buffetPackages}
          busy={busy}
          onClose={() => setSeating(false)}
          onSeat={(body) =>
            void run(() => floorApi.openSession(branchId, { ...body, tableIds: mode.tableIds })).then((r) => {
              setSeating(false);
              if (r) setMode({ kind: "idle", selectedSessionId: r.id });
            })
          }
        />
      )}

      {bookings && (
        <ReservationsDialog branchId={branchId} now={now} onClose={() => setBookings(false)}
          onSeated={(id) => { setBookings(false); reload(); setMode({ kind: "idle", selectedSessionId: id }); }} />
      )}

      {qrFor && sessions.get(qrFor) && (
        <QrDialog
          tables={sessions.get(qrFor)!.tableIds.flatMap((id) => tableById.get(id) ?? [])}
          origin={window.location.origin}
          busy={busy}
          onClose={() => setQrFor(null)}
          onRotate={(t) => void run(() => floorApi.rotateTableQr(t.id))}
        />
      )}
    </div>
  );
}
