"use client";
import { useCallback, useMemo, useState } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchFloor } from "../api-client";
import type { FloorSession } from "../schema";

/**
 * The branch floor (tables + open parties), kept live. `run` wraps a change:
 * one at a time, errors surfaced, floor reloaded afterwards.
 */
export function useFloor(branchId: string) {
  const { data: floor, error, setError, live, reload } = useLiveQuery(
    branchId,
    (signal) => fetchFloor(branchId, signal),
    { channel: `floor:${branchId}`, tables: ["table_sessions", "order_items"], filter: `branch_id=eq.${branchId}` },
  );
  const [busy, setBusy] = useState(false);

  const sessions = useMemo(
    () => new Map<string, FloorSession>((floor?.sessions ?? []).map((s) => [s.id, s])),
    [floor],
  );

  const run = useCallback(
    async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await change();
        setError(null);
        return result;
      } catch (err) {
        setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
        return undefined;
      } finally {
        setBusy(false);
        reload();
      }
    },
    [reload, setError],
  );

  return { floor, sessions, error, live, busy, run, reload, dismissError: () => setError(null) };
}
