"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge, ErrorNotice } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { fetchPosConfig } from "@/modules/pos/api-client";
import type { PosStation } from "@/modules/pos/schema";
import { useKitchenItems } from "./hooks/use-kitchen-items";
import { groupTickets } from "./lib/group-tickets";
import { StationFilter } from "./ui/station-filter";
import { TicketCard } from "./ui/ticket-card";

/** Container for the kitchen display: one screen per station (or all). */
export function KitchenScreen({ branchId, initialStation }: { branchId: string; initialStation?: string }) {
  const [station, setStation] = useState(initialStation);
  const [stations, setStations] = useState<PosStation[]>([]);
  const { items, error, live, bump, reload } = useKitchenItems(branchId, station);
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
        <StationFilter stations={stations} selected={station} onSelect={setStation} />
        <Badge tone={live === "live" ? "success" : "warn"}>
          {live === "live" ? "● เชื่อมต่อสด" : live === "polling" ? "● อัปเดตทุก 30 วินาที" : "● กำลังเชื่อมต่อ…"}
        </Badge>
      </header>
      {error && <div className="mb-4"><ErrorNotice message={error} onRetry={reload} /></div>}
      {items === null ? (
        <p className="text-stone-400">กำลังโหลด…</p>
      ) : tickets.length === 0 ? (
        <p className="mt-24 text-center text-xl text-stone-400">ไม่มีออร์เดอร์ค้าง</p>
      ) : (
        <div className="grid gap-4 text-stone-900 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {tickets.map((t) => <TicketCard key={t.orderId} ticket={t} now={now} onBump={bump} />)}
        </div>
      )}
    </div>
  );
}
