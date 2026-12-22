"use client";
import { useMemo } from "react";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchFloor } from "../api-client";
import type { FloorSession } from "../schema";

/** The branch floor (tables + open parties), kept live, with a runner for changes. */
export function useFloor(branchId: string) {
  const { data: floor, error, setError, live, reload } = useLiveQuery(
    branchId,
    (signal) => fetchFloor(branchId, signal),
    { channel: `floor:${branchId}`, tables: ["table_sessions", "order_items"], filter: `branch_id=eq.${branchId}` },
  );
  const { busy, run } = useActionRunner(setError, reload);

  const sessions = useMemo(
    () => new Map<string, FloorSession>((floor?.sessions ?? []).map((s) => [s.id, s])),
    [floor],
  );

  return { floor, sessions, error, live, busy, run, reload, dismissError: () => setError(null) };
}
