"use client";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { applyBumps, nextKitchenStatus, type Bump } from "@rm/restaurant";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useOnline } from "@/hooks/use-online";
import { offlineCache } from "@/lib/offline-cache";
import { fetchKitchenItems } from "../api-client";
import { bumpQueue, noBumps } from "../lib/bump-queue";
import type { KitchenItem } from "../schema";

const KEEP_MS = 12 * 60 * 60_000;
const noSubscribe = () => () => {};

/**
 * Open kitchen items for a branch/station, kept live (Realtime + 30 s polling).
 * Without a connection the last list stays, also after a restart, and taps are
 * kept on the device until they can be sent.
 */
export function useKitchenItems(branchId: string, station: string | undefined) {
  const key = `kitchen:${branchId}:${station ?? "*"}`;
  const online = useOnline();
  const { data, setData, error, setError, live, reload } = useLiveQuery(
    key,
    async (signal) => {
      const items = await fetchKitchenItems(branchId, station, signal);
      offlineCache.write(key, { at: Date.now(), items });
      return items;
    },
    { channel: `kitchen:${branchId}`, tables: ["order_items", "pickup_tickets"], filter: `branch_id=eq.${branchId}` },
  );

  const queue = typeof window === "undefined" ? null : bumpQueue(branchId);
  const bumps = useSyncExternalStore(queue?.subscribe ?? noSubscribe, queue?.getSnapshot ?? noBumps, noBumps);
  const refused = useCallback((reasons: string[]) => {
    if (reasons.length === 0) return;
    setError(reasons.at(-1)!);
    reload();
  }, [reload, setError]);
  const sent = useCallback((b: Bump) => setData((list) => list && applyBumps(list, [b])), [setData]);
  useEffect(() => queue?.start(sent, refused), [queue, sent, refused]);

  // Back online: what was ordered meanwhile, without waiting for the next poll.
  useEffect(() => {
    if (online) reload();
  }, [online, reload]);

  // Opened without a connection: the list this screen last had today.
  const [openedAt] = useState(() => Date.now());
  const cached = useMemo(() => {
    if (data || !error) return null;
    const saved = offlineCache.read<{ at: number; items: KitchenItem[] }>(key);
    return saved && openedAt - saved.at < KEEP_MS ? saved.items : null;
  }, [data, error, key, openedAt]);

  const known = data ?? cached;
  const items = useMemo(() => known && applyBumps(known, bumps), [known, bumps]);

  /** One-tap bump: shows at once; the server's refusal brings the real list back. */
  const bump = useCallback((item: KitchenItem) => {
    const next = nextKitchenStatus(item.status);
    if (!queue || (next !== "preparing" && next !== "ready" && next !== "served")) return;
    void queue.push({ itemId: item.id, status: next }).then(refused);
  }, [queue, refused]);

  return { items, error: online ? error : null, live, bump, reload, online, unsent: bumps.length };
}
