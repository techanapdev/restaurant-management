"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import * as transfersApi from "../api-client";
import type { StaffTransfersData } from "../schema";

const REFRESH_MS = 30_000;

/**
 * Requests and what I can ask for. Refreshes while the tab is visible (the
 * other branch decides on its own time); every change reloads. A failed load
 * keeps the last data and sets `error`; a failed change toasts the server's
 * message and returns undefined.
 */
export function useStaffTransfers(tenantId: string, initial: StaffTransfersData | null) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const inflight = useRef<AbortController | null>(null);
  const loadedOnServer = useRef(initial !== null);

  const reload = useCallback(async () => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    try {
      setData(await transfersApi.fetchStaffTransfers(tenantId, ctrl.signal));
      setError(null);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่ได้");
    }
  }, [tenantId]);

  useEffect(() => {
    if (!loadedOnServer.current) void reload(); // the server could not load it: try once from here
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, REFRESH_MS);
    return () => {
      clearInterval(t);
      inflight.current?.abort();
    };
  }, [reload]);

  const run = useCallback(
    async <T,>(change: () => Promise<T>, done: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await change();
        toast.success(done);
        return result;
      } catch (err) {
        toast.error("ทำรายการไม่สำเร็จ", err instanceof Error ? err.message : undefined);
        return undefined;
      } finally {
        setBusy(false);
        void reload();
      }
    },
    [toast, reload],
  );

  return { data, error, busy, reload, run };
}
