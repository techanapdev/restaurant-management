"use client";
import { useState } from "react";
import { useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as preorderApi from "../api-client";
import type { DecideBody, StaffPreorder } from "../schema";

const NONE: StaffPreorder[] = [];
const DONE = { accepted: "รับแล้ว จะเตือนเมื่อถึงเวลาส่งเข้าครัว", kitchen: "ส่งเข้าครัวแล้ว", refused: "ไม่รับออร์เดอร์นี้แล้ว ลูกค้าเห็นเหตุผลในลิงก์" };

/** The branch's orders ahead, kept fresh, and what staff do with them. */
export function usePreorders(branchId: string, onDecided?: () => void) {
  const toast = useToast();
  // A failed load says nothing here (offline, the POS shows its own state); the last list stays up.
  const { data, reload } = useLiveQuery(
    `preorders:${branchId}`,
    (signal) => preorderApi.fetchBranchPreorders(branchId, signal),
    { channel: `preorders:${branchId}`, tables: ["preorders"], filter: `branch_id=eq.${branchId}` },
    30_000,
  );
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useActionRunner(setError, reload);

  const decide = async (order: StaffPreorder, body: DecideBody) => {
    const done = await run(() => preorderApi.decidePreorder(order.id, body));
    if (!done) return;
    toast.success(`#${order.code} ${DONE[done.status]}`);
    onDecided?.();
  };
  return { orders: data ?? NONE, reload, busy, error, clearError: () => setError(null), decide };
}
