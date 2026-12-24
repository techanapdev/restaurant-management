"use client";
import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { pickupAction } from "./api-client";
import type { PickupAction } from "./schema";

/** Call a number (again) or hand its order over; on kitchen tickets and in the POS list. */
export function PickupActions({ orderId, called, onDone, className }: {
  orderId: string;
  called: boolean;
  onDone: () => void;
  className?: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<PickupAction | null>(null);

  async function run(action: PickupAction) {
    setBusy(action);
    try {
      await pickupAction(orderId, action);
    } catch (err) {
      toast.error("ทำรายการไม่สำเร็จ", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
      onDone();
    }
  }

  return (
    <div className={cn("flex gap-2", className)}>
      <Button variant="secondary" className="flex-1" loading={busy === "call"} disabled={busy !== null} onClick={() => void run("call")}>
        {called ? "เรียกซ้ำ" : "เรียกลูกค้า"}
      </Button>
      {called && (
        <Button className="flex-1" loading={busy === "collect"} disabled={busy !== null} onClick={() => void run("collect")}>รับแล้ว</Button>
      )}
    </div>
  );
}
