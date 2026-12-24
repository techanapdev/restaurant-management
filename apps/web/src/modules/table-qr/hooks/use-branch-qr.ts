"use client";
import { useState } from "react";
import { useToast } from "@/components/ui";
import * as qrApi from "../api-client";
import type { BranchQr, QrSettingsBody } from "../schema";

/** The branch's QR settings; `initial` is null when the server could not load them. */
export function useBranchQr(branchId: string, initial: BranchQr | null) {
  const toast = useToast();
  const [data, setData] = useState(initial);
  const [loadError, setLoadError] = useState<string | null>(initial ? null : "โหลดการตั้งค่า QR ไม่สำเร็จ");
  const [busy, setBusy] = useState(false);

  async function change(run: () => Promise<BranchQr>, onError: (message: string) => void) {
    setBusy(true);
    try {
      setData(await run());
      setLoadError(null);
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    data, loadError, busy,
    reload: () => void change(() => qrApi.getBranchQr(branchId), setLoadError),
    save: async (body: QrSettingsBody) => {
      const ok = await change(() => qrApi.saveBranchQr(branchId, body), (m) => toast.error("บันทึกไม่สำเร็จ", m));
      if (ok) toast.success("บันทึกการตั้งค่า QR แล้ว", "มีผลกับการสแกนครั้งต่อไป");
    },
  };
}
