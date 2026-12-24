"use client";
import { useEffect, useMemo, useState } from "react";
import { DashboardLink, SwitchUser } from "@/components/dashboard-link";
import { ErrorNotice, Icon, LiveBadge } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { useScreenPresence } from "@/hooks/use-screen-presence";
import { fetchPosConfig } from "@/modules/pos/api-client";
import { PrintAlerts } from "@/modules/printing/print-alerts";
import type { PosStation } from "@/modules/pos/schema";
import { PickupActions } from "@/modules/pickup/pickup-actions";
import { SoldOutButton } from "@/modules/sold-out/sold-out-button";
import { WaitingOrdersNotice, useWaitingOrders } from "@/modules/table-qr/waiting-orders";
import { useKeepOffline } from "./hooks/use-keep-offline";
import { useKitchenItems } from "./hooks/use-kitchen-items";
import { groupTickets } from "./lib/group-tickets";
import { StationFilter } from "./ui/station-filter";
import { TicketCard } from "./ui/ticket-card";

/** Container for the kitchen display: one screen per station (or all). */
export function KitchenScreen({ tenantId, branchId, initialStation, seesDashboard }: {
  tenantId: string;
  branchId: string;
  initialStation?: string;
  /** May open the branch dashboard (report.read); others get no link to it. */
  seesDashboard: boolean;
}) {
  const [station, setStation] = useState(initialStation);
  const [stations, setStations] = useState<PosStation[]>([]);
  const { items, error, live, bump, reload, online, unsent } = useKitchenItems(branchId, station);
  useScreenPresence(branchId, "kitchen");
  useKeepOffline(`/t/${tenantId}/b/${branchId}/kitchen`);
  // Empty for people who only cook: they see an order once it has been accepted.
  const waitingOrders = useWaitingOrders(branchId, reload);
  const now = useNow();
  const tickets = useMemo(() => groupTickets(items ?? []), [items]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchPosConfig(branchId, ctrl.signal)
      .then((c) => setStations(c.stations.filter((s) => s.output !== "printer")))
      .catch(() => setStations([]));
    return () => ctrl.abort();
  }, [branchId]);

  return (
    <div className="min-h-dvh bg-stone-900 p-4 text-stone-100">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {seesDashboard && <DashboardLink tenantId={tenantId} branchId={branchId} dark />}
          <StationFilter stations={stations} selected={station} onSelect={setStation} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SoldOutButton branchId={branchId} dark />
          <LiveBadge state={live} />
          {!seesDashboard && <SwitchUser dark />}
        </div>
      </header>
      <PrintAlerts branchId={branchId} className="mb-4" />
      <div className="mb-4 empty:hidden"><WaitingOrdersNotice waiting={waitingOrders} /></div>
      {!online && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-lg bg-amber-100 px-4 py-3 text-amber-950">
          <Icon name="alert" className="mt-1" />
          <span>
            <span className="block text-lg font-semibold">เน็ตหลุด ออร์เดอร์ใหม่ยังไม่ขึ้นจอนี้</span>
            <span className="block">รับจากใบครัวหรือถามหน้าร้าน รายการด้านล่างกดต่อได้ตามปกติ{unsent > 0 && ` · รอส่ง ${unsent} รายการ`}</span>
          </span>
        </p>
      )}
      {error && <div className="mb-4"><ErrorNotice message={error} onRetry={reload} /></div>}
      {items === null ? (
        <p className="text-stone-400">{online ? "กำลังโหลด…" : "ยังไม่มีรายการที่บันทึกไว้ในเครื่องนี้"}</p>
      ) : tickets.length === 0 ? (
        <p className="mt-24 text-center text-xl text-stone-400">ไม่มีออร์เดอร์ค้าง</p>
      ) : (
        <div className="grid gap-4 text-stone-900 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {tickets.map((t) => <TicketCard key={t.orderId} ticket={t} now={now} onBump={bump}
            actions={t.pickup && <PickupActions orderId={t.orderId} called={t.pickup.called} onDone={reload} className="mt-auto border-t border-stone-200 p-3" />} />)}
        </div>
      )}
    </div>
  );
}
