"use client";
import { useCallback } from "react";
import { useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as printingApi from "../api-client";

/** Print jobs are not on Realtime (staff may not read them), so ask often, on a hidden tab too. A slip counts as stuck after 30 seconds. */
const POLL_MS = 20_000;

/** Slips that did not print at this branch, and what staff can do about them. */
export function usePrintAlerts(branchId: string) {
  const toast = useToast();
  // A failed load says nothing here: the screen shows its own connection state, and the last alerts stay up.
  const { data, reload } = useLiveQuery(`print-alerts:${branchId}`, (signal) => printingApi.getPrintAlerts(branchId, signal), null, POLL_MS, "keep");
  const onError = useCallback((message: string | null) => { if (message) toast.error("ทำรายการไม่สำเร็จ", message); }, [toast]);
  const { busy, run } = useActionRunner(onError, reload);

  return {
    alerts: data,
    busy,
    reprint: (jobId: string) =>
      void run(() => printingApi.reprintJob(jobId)).then((r) => r && toast.success("ส่งพิมพ์ใหม่แล้ว")),
    reroute: (jobId: string, printer: { key: string; name: string }) =>
      void run(() => printingApi.rerouteJob(jobId, printer.key)).then((r) => r && toast.success(`ส่งไปพิมพ์ที่ ${printer.name} แล้ว`)),
    acknowledge: (jobIds: string[]) => void run(() => printingApi.acknowledgeJobs(jobIds)),
  };
}
