"use client";
import { useCallback, useEffect, useState } from "react";
import { fetchMenu, fetchPosConfig } from "../api-client";
import { offlineCache } from "../lib/device";
import type { PosConfig, PosMenu } from "../schema";

type Source = "loading" | "live" | "cache" | "unavailable";

interface PosData {
  config: PosConfig | null;
  menu: PosMenu | null;
  source: Source;
  reload: () => void;
}

/** Menu + branch config: live when online, last good copy when not. */
export function usePosData(branchId: string): PosData {
  const [state, setState] = useState<Omit<PosData, "reload">>({ config: null, menu: null, source: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const key = `branch:${branchId}`;
    Promise.all([fetchPosConfig(branchId, ctrl.signal), fetchMenu(branchId, ctrl.signal)])
      .then(([config, menu]) => {
        offlineCache.write(key, { config, menu });
        setState({ config, menu, source: "live" });
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        const cached = offlineCache.read<{ config: PosConfig; menu: PosMenu }>(key);
        setState(cached ? { ...cached, source: "cache" } : { config: null, menu: null, source: "unavailable" });
      });
    return () => ctrl.abort();
  }, [branchId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
