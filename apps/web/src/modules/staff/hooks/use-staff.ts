"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";
import * as staffApi from "../api-client";
import type { StaffOverview } from "../schema";

/**
 * The shop's staff page data. Starts from what the server rendered (or loads it
 * when that failed) and reloads after every change. Failed changes become a
 * toast with the server's message.
 */
export function useStaff(tenantId: string, initial: StaffOverview | null) {
  const toast = useToast();
  const [overview, setOverview] = useState(initial);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(initial !== null);

  const reload = useCallback(async () => {
    try {
      setOverview(await staffApi.fetchStaffOverview(tenantId));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "โหลดรายชื่อพนักงานไม่ได้");
    }
  }, [tenantId]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void reload();
  }, [reload]);

  /** Run one change; true when it worked. */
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
        setBusy(false);
        void reload();
      }
    },
    [reload, toast],
  );

  return { overview, loadError, busy, reload, run };
}
