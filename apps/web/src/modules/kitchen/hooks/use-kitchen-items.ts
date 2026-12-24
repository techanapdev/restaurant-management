"use client";
import { useCallback } from "react";
import { nextKitchenStatus } from "@rm/restaurant";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchKitchenItems, updateKitchenItem } from "../api-client";
import type { KitchenItem } from "../schema";

/** Open kitchen items for a branch/station, kept live (Realtime + 30 s polling). */
export function useKitchenItems(branchId: string, station: string | undefined) {
  const { data: items, setData, error, setError, live, reload } = useLiveQuery(
    `${branchId}:${station ?? "*"}`,
    (signal) => fetchKitchenItems(branchId, station, signal),
    { channel: `kitchen:${branchId}`, tables: ["order_items", "pickup_tickets"], filter: `branch_id=eq.${branchId}` },
  );

  /** One-tap bump with optimistic update; reloads if the server refuses. */
  const bump = useCallback(
    async (item: KitchenItem) => {
      const next = nextKitchenStatus(item.status);
      if (next !== "preparing" && next !== "ready" && next !== "served") return;
      setData((list) =>
        (list ?? []).map((i) => (i.id === item.id ? { ...i, status: next } : i)).filter((i) => i.status !== "served"),
      );
      try {
        await updateKitchenItem(item.id, { status: next });
      } catch (err) {
        setError(err instanceof Error ? err.message : "อัปเดตไม่สำเร็จ");
        reload();
      }
    },
    [reload, setData, setError],
  );

  return { items, error, live, bump, reload };
}
