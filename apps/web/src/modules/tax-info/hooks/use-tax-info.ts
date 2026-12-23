"use client";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui";
import * as taxApi from "../api-client";
import type { TaxInfo, TaxInfoBody } from "../schema";

/** The saved tax details: retry a failed first load, save, and refresh (open bills change while the page is up). */
export function useTaxInfo(tenantId: string, initial: TaxInfo | null) {
  const [info, setInfo] = useState(initial);
  const [error, setError] = useState<string | null>(initial ? null : "โหลดข้อมูลภาษีไม่สำเร็จ");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const run = useCallback(async (load: () => Promise<TaxInfo>, done?: string) => {
    setBusy(true);
    try {
      setInfo(await load());
      setError(null);
      if (done) toast.success(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }, [toast]);

  const reload = useCallback(() => run(() => taxApi.getTaxInfo(tenantId)), [run, tenantId]);
  const save = useCallback((body: TaxInfoBody) => run(() => taxApi.saveTaxInfo(tenantId, body), "บันทึกข้อมูลภาษีแล้ว"), [run, tenantId]);
  return { info, error, busy, reload, save };
}
