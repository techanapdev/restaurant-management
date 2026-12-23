"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Switch, useToast } from "@/components/ui";
import * as subscriptionApi from "../api-client";

export function AutoRenewSwitch({ tenantId, on }: { tenantId: string; on: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(on);
  const [busy, setBusy] = useState(false);
  return (
    <Switch label="ตัดบัตรทุกเดือน" checked={value} disabled={busy} onChange={async (next) => {
      setBusy(true);
      try {
        await subscriptionApi.setAutoRenew(tenantId, next);
        setValue(next);
        toast.success(next ? "เปิดตัดบัตรทุกเดือนแล้ว" : "ปิดแล้ว จะไม่ตัดบัตรเดือนถัดไป");
        router.refresh();
      } catch (err) {
        toast.error("เปลี่ยนไม่สำเร็จ", err instanceof Error ? err.message : undefined);
      } finally {
        setBusy(false);
      }
    }} />
  );
}
