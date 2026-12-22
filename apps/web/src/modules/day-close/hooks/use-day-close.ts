"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import * as dayCloseApi from "../api-client";
import type { DayClose, DayCloseStatus } from "../schema";

const REFRESH_MS = 15_000;

/**
 * Today's drawer and totals plus past closes. Cash sales arrive from the POS
 * on their own, so the screen refreshes while visible; every change reloads.
 * A failed load keeps the last data and shows `error`; a failed change toasts
 * the server's message.
 */
export function useDayClose(branchId: string, initial: { status: DayCloseStatus; history: DayClose[] }) {
  const [status, setStatus] = useState(initial.status);
  const [history, setHistory] = useState(initial.history);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const inflight = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    try {
      const [s, h] = await Promise.all([
        dayCloseApi.getStatus(branchId, ctrl.signal),
        dayCloseApi.getHistory(branchId, ctrl.signal),
      ]);
      setStatus(s);
      setHistory(h);
      setError(null);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่ได้");
    }
  }, [branchId]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, REFRESH_MS);
    return () => {
      clearInterval(t);
      inflight.current?.abort();
    };
  }, [reload]);

  /** Run one change at a time; reload after it either way. */
  const run = useCallback(
    async <T,>(change: () => Promise<T>, done?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await change();
        if (done) toast.success(done);
        return result;
      } catch (err) {
        toast.error("ทำรายการไม่สำเร็จ", err instanceof Error ? err.message : undefined);
        return undefined;
      } finally {
        await reload();
        setBusy(false);
      }
    },
    [reload, toast],
  );

  return { status, history, error, busy, run, reload };
}
