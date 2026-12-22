"use client";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui";
import * as billingApi from "../api-client";
import type { BillingPolicyBody, BranchBillingPolicy } from "../schema";

/**
 * The saved bill policy: reload after a failed first load, save with a toast.
 * `initial` is null when the server could not load it.
 */
export function useBillingPolicy(branchId: string, initial: BranchBillingPolicy | null) {
  const [policy, setPolicy] = useState(initial);
  const [loadError, setLoadError] = useState<string | null>(initial ? null : "โหลดนโยบายบิลไม่สำเร็จ");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setPolicy(await billingApi.getBilling(branchId));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "โหลดนโยบายบิลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  const save = useCallback(async (body: BillingPolicyBody) => {
    setSaving(true);
    try {
      setPolicy(await billingApi.saveBilling(branchId, body));
      toast.success("บันทึกนโยบายบิลแล้ว", "บิลที่ออกจากนี้ใช้ค่าใหม่");
    } catch (err) {
      toast.error("บันทึกไม่สำเร็จ", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }, [branchId, toast]);

  return { policy, loadError, loading, saving, reload, save };
}
