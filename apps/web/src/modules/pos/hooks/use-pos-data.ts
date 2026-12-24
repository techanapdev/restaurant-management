"use client";
import { useMemo } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchMenu, fetchPosConfig } from "../api-client";
import { offlineCache } from "@/lib/offline-cache";
import type { PosConfig, PosMenu } from "../schema";

type Source = "loading" | "live" | "cache" | "unavailable";

interface PosData {
  config: PosConfig | null;
  menu: PosMenu | null;
  source: Source;
  reload: () => void;
}

const POLL_MS = 60_000;

/**
 * Menu + branch config: live when online, last good copy when not. Reloads when a dish at the
 * branch sells out or comes back (Realtime), and every minute in case that was missed.
 */
export function usePosData(branchId: string): PosData {
  const key = `branch:${branchId}`;
  const { data, error, reload } = useLiveQuery(
    key,
    async (signal) => {
      const [config, menu] = await Promise.all([fetchPosConfig(branchId, signal), fetchMenu(branchId, signal)]);
      offlineCache.write(key, { config, menu });
      return { config, menu };
    },
    { channel: `pos-menu:${branchId}`, tables: ["menu_item_branch_overrides"], filter: `branch_id=eq.${branchId}` },
    POLL_MS,
  );
  const failed = error !== null;
  const cached = useMemo(
    () => (failed && !data ? offlineCache.read<{ config: PosConfig; menu: PosMenu }>(key) : null),
    [failed, data, key],
  );

  if (data) return { ...data, source: failed ? "cache" : "live", reload };
  if (cached) return { ...cached, source: "cache", reload };
  return { config: null, menu: null, source: failed ? "unavailable" : "loading", reload };
}
