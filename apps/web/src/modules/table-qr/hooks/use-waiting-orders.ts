"use client";
import { useMemo, useState } from "react";
import { useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as qrApi from "../api-client";
import type { WaitingOrder } from "../schema";

const NONE: WaitingOrder[] = [];

/** QR orders waiting for staff at this branch. */
export function useWaitingOrders(branchId: string, onDecided?: () => void) {
  const toast = useToast();
  // A failed load says nothing here (offline, the POS shows its own state); the last list stays up.
  const { data, reload } = useLiveQuery(
    `qr-orders:${branchId}`,
    (signal) => qrApi.getWaitingOrders(branchId, signal),
    { channel: `qr-orders:${branchId}`, tables: ["qr_order_requests"], filter: `branch_id=eq.${branchId}` },
    15_000,
  );
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useActionRunner(setError, reload);
  const orders = data ?? NONE;

  /** Orders waiting per party. */
  const perSession = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) m.set(o.sessionId, (m.get(o.sessionId) ?? 0) + 1);
    return m;
  }, [orders]);

  const decide = async (order: WaitingOrder, accept: boolean, reason?: string) => {
    const done = await run(() => qrApi.decideOrder(order.id, { accept, reason }));
    if (!done) return;
    toast.success(accept ? `ส่งออร์เดอร์โต๊ะ ${order.label} เข้าครัวแล้ว` : `ไม่รับออร์เดอร์โต๊ะ ${order.label} แล้ว`);
    onDecided?.();
  };

  return { orders, perSession, busy, error, clearError: () => setError(null), decide };
}
export type WaitingOrders = ReturnType<typeof useWaitingOrders>;
