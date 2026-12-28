"use client";
import { useMemo, useState } from "react";
import { IDLE, floorDrop, floorTap, type FloorCommand, type FloorMode } from "@rm/restaurant";
import { DashboardLink, SwitchUser } from "@/components/dashboard-link";
import { Button, ErrorNotice, Icon, LinkButton, LiveBadge, Tabs, Skeleton } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { useScreenPresence } from "@/hooks/use-screen-presence";
import * as floorApi from "./api-client";
import { useFloor } from "./hooks/use-floor";
import type { FloorTable } from "./schema";
import { CounterStrip } from "./ui/counter-strip";
import { DropDialog, type DropOption } from "./ui/drop-dialog";
import { FloorGrid } from "./ui/floor-grid";
import { FloorSummary } from "./ui/floor-summary";
import { LiveFloorPlan } from "./ui/plan/live-floor-plan";
import { placedTable } from "./lib/plan";
import { bkkDate, clock } from "@/modules/reservations/constants";
import { useDayReservations } from "@/modules/reservations/hooks/use-day-reservations";
import { ReservationsDialog } from "@/modules/reservations/ui/reservations-dialog";
import { SeatDialog } from "./ui/seat-dialog";
import { SessionPanel } from "./ui/session-panel";
import { SplitDialog } from "./ui/split-dialog";
import { OfflineCashStatus } from "@/modules/offline-cash/offline-cash-status";
import { SessionQrDialog } from "@/modules/table-qr/session-qr-dialog";
import { PreorderNotice } from "@/modules/preorder/preorder-notice";
import { useWaitingOrders, WaitingOrdersNotice } from "@/modules/table-qr/waiting-orders";
import { PageTour } from "@/components/tour/page-tour";

const HINTS: Record<Exclude<FloorMode["kind"], "idle">, string> = {
  seat: "เลือกโต๊ะว่างที่จะนั่งด้วยกัน แล้วกด “เปิดโต๊ะ”",
  add: "แตะโต๊ะว่างที่จะเพิ่มให้กลุ่มนี้",
  merge: "แตะโต๊ะที่จะรวมเข้ามา (ออร์เดอร์และลูกค้าจะย้ายมาด้วย)",
  move: "แตะโต๊ะว่างที่จะย้ายไป",
};

/** Container for the floor plan: who sits where, seat, move, merge, split, close. */
export function FloorScreen({ tenantId, branchId, canEditLayout, seesDashboard }: {
  tenantId: string;
  branchId: string;
  /** Show the link to the floor plan editor (table.manage). */
  canEditLayout: boolean;
  /** May open the branch dashboard (report.read); others get no link to it. */
  seesDashboard: boolean;
}) {
  const { floor, sessions, error, live, busy, run, reload, dismissError } = useFloor(branchId);
  useScreenPresence(branchId, "floor");
  const waitingOrders = useWaitingOrders(branchId, reload);
  const nowMs = useNow();
  const now = new Date(nowMs);
  const [mode, setMode] = useState<FloorMode>(IDLE);
  const [seating, setSeating] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  // Which area's plan to show; "list" = the plain grid of all tables.
  const [view, setView] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ from: string; to: string; options: DropOption[] } | null>(null);
  const [splitting, setSplitting] = useState(false);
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
    if (next.command) void send(next.command);
  }

  const send = (cmd: FloorCommand) => run(() =>
    cmd.kind === "addTable" ? floorApi.addTable(cmd.sessionId, cmd.tableId)
    : cmd.kind === "merge" ? floorApi.mergeSessions(cmd.targetId, cmd.sourceId)
    : floorApi.moveTable(cmd.sessionId, cmd.fromTableId, cmd.toTableId));

  /** A table was dragged onto another: nothing happens until staff confirm. */
  function dropped(from: FloorTable, to: FloorTable) {
    const choices = floorDrop(from, to);
    const seat = choices.find((c) => c.kind === "seat");
    if (seat) {
      setMode({ kind: "seat", tableIds: seat.tableIds });
      setSeating(true);
      return;
    }
    const partyOf = (t: FloorTable) => (t.sessionId && sessions.get(t.sessionId)?.label) || t.label;
    const options = choices.flatMap((c): DropOption[] => {
      if (c.kind !== "command") return [];
      const { command } = c;
      if (command.kind === "moveTable") return [{ command, title: `ย้ายไปโต๊ะ ${to.label}`, detail: `โต๊ะ ${from.label} จะว่าง ออร์เดอร์ตามไปด้วย` }];
      if (command.kind === "merge") return [{ command, title: `รวม ${partyOf(from)} เข้ากับ ${partyOf(to)}`, detail: "ลูกค้าและออร์เดอร์รวมเป็นบิลเดียว" }];
      return [from.sessionId
        ? { command, title: `ใช้ทั้ง ${from.label} และ ${to.label}`, detail: "กลุ่มเดียวกันนั่งสองโต๊ะ" }
        : { command, title: `เพิ่มโต๊ะ ${from.label} ให้ ${partyOf(to)}`, detail: "กลุ่มเดียวกันนั่งเพิ่มอีกโต๊ะ" }];
    });
    if (options.length > 0) setDrop({ from: partyOf(from), to: partyOf(to), options });
  }

  const isSelected = (t: FloorTable) =>
    mode.kind === "seat" ? mode.tableIds.includes(t.id)
    : mode.kind === "idle" ? t.sessionId !== null && t.sessionId === mode.selectedSessionId
    : mode.kind === "add" || mode.kind === "move" ? t.sessionId === mode.sessionId
    : t.sessionId === mode.targetId;
  const isDisabled = (t: FloorTable) =>
    (mode.kind === "seat" || mode.kind === "add" || mode.kind === "move") ? t.sessionId !== null
    : mode.kind === "merge" ? t.sessionId === null || t.sessionId === mode.targetId
    : false;

  const areas = floor.areas;
  const currentView = view ?? areas[0]?.id ?? "list";
  const area = areas.find((a) => a.id === currentView);
  const unplaced = floor.tables.filter((t) => !placedTable(t));

  const seatTables = mode.kind === "seat" ? mode.tableIds.flatMap((id) => tableById.get(id) ?? []) : [];

  const partyTables = (selected?.tableIds ?? []).flatMap((id) => tableById.get(id) ?? []).sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true }));

  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-1">
      <section className="flex min-h-0 flex-col gap-3 overflow-hidden bg-stone-50 p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {seesDashboard && <DashboardLink tenantId={tenantId} branchId={branchId} />}
            <h1 className="text-lg font-semibold">{floor.branchName}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LiveBadge state={live} />
            <OfflineCashStatus />
            <PageTour screen="floor" />
            <Button variant="secondary" size="sm" onClick={() => setBookings(true)}>
              การจอง{waiting > 0 && <span className="rounded-md bg-sky-100 px-1.5 text-xs font-semibold text-sky-800">{waiting}</span>}
            </Button>
            {canEditLayout && (
              <LinkButton size="sm" href={`/t/${tenantId}/b/${branchId}/floor/layout`}><Icon name="edit" size={15} />จัดผัง</LinkButton>
            )}
            <LinkButton size="sm" variant="primary" href={`/t/${tenantId}/b/${branchId}/pos`}>ขายกลับบ้าน</LinkButton>
            {!seesDashboard && <SwitchUser />}
          </div>
        </header>

        <WaitingOrdersNotice waiting={waitingOrders} />
        <PreorderNotice tenantId={tenantId} branchId={branchId} onDecided={reload} />
        {error && <ErrorNotice message={error} onRetry={dismissError} />}

        {mode.kind !== "idle" && (
          <div role="status" data-tour="floor-seat-bar" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2 text-brand-900">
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
          <Tabs
            label="พื้นที่"
            options={[...areas.map((a) => ({ value: a.id, label: a.name })), { value: "list", label: "รายการโต๊ะ" }]}
            value={currentView}
            onChange={setView}
          />
        )}

        <div data-tour="floor-tables" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <CounterStrip
            sessions={floor.sessions.filter((s) => s.tableIds.length === 0)}
            checkoutHref={(s) => `/t/${tenantId}/b/${branchId}/checkout/${s.id}?bill=1`}
          />
          {area ? (
            <>
              <FloorSummary tables={floor.tables.filter((t) => t.areaId === area.id)} sessions={sessions} now={now} />
              <div className="min-h-[max(16rem,40dvh)] flex-1">
                <LiveFloorPlan area={area} assets={floor.assets} onDrop={mode.kind === "idle" && !busy ? dropped : undefined} tables={floor.tables} sessions={sessions} now={now}
                  isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} waitingOrders={waitingOrders.perSession} />
              </div>
              {unplaced.length > 0 && (
                <section aria-label="ยังไม่ได้วางในผัง" className="shrink-0 pb-4">
                  <h2 className="mb-2 text-sm font-medium text-stone-500">ยังไม่ได้วางในผัง</h2>
                  <FloorGrid tables={unplaced} sessions={sessions} now={now} isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} waitingOrders={waitingOrders.perSession} />
                </section>
              )}
            </>
          ) : (
            <FloorGrid tables={floor.tables} sessions={sessions} now={now} isSelected={isSelected} isDisabled={isDisabled} onTap={tap} bookedAt={soon} waitingOrders={waitingOrders.perSession} />
          )}
        </div>
      </section>

      {selected ? (
        <SessionPanel
          key={selected.id}
          session={selected}
          tables={partyTables}
          onRemoveTable={(id) => void run(() => floorApi.removeTable(selected.id, id))}
          onMoveTable={(id) => setMode({ kind: "move", sessionId: selected.id, fromTableId: id })}
          onSplit={() => setSplitting(true)}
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
        <aside className="hidden items-center justify-center border-l border-stone-200 bg-white p-6 text-center text-sm text-stone-500 lg:flex">
          <p>แตะโต๊ะเพื่อเปิดหรือดูรายละเอียด<br />ลากโต๊ะไปวางบนอีกโต๊ะเพื่อย้ายหรือรวม</p>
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

      {drop && (
        <DropDialog {...drop} busy={busy} onClose={() => setDrop(null)}
          onChoose={(cmd) => void send(cmd).then((r) => { setDrop(null); if (r) setMode({ kind: "idle", selectedSessionId: r.id }); })} />
      )}

      {splitting && selected && (
        <SplitDialog session={selected} tables={partyTables} busy={busy} onClose={() => setSplitting(false)}
          onSplit={(body) => void run(() => floorApi.splitSession(selected.id, body)).then((r) => {
            setSplitting(false);
            if (r) setMode({ kind: "idle", selectedSessionId: r.id });
          })} />
      )}

      {bookings && (
        <ReservationsDialog branchId={branchId} now={now} onClose={() => setBookings(false)}
          onSeated={(id) => { setBookings(false); reload(); setMode({ kind: "idle", selectedSessionId: id }); }} />
      )}

      {qrFor && sessions.get(qrFor) && (
        <SessionQrDialog
          key={qrFor}
          sessionId={qrFor}
          label={sessions.get(qrFor)!.label}
          tables={sessions.get(qrFor)!.tableIds.flatMap((id) => tableById.get(id) ?? [])}
          tableBusy={busy}
          onRotateTable={canEditLayout ? (t) => void run(() => floorApi.rotateTableQr(t.id)) : undefined}
          onClose={() => setQrFor(null)}
        />
      )}
    </div>
  );
}
