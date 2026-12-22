"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as branchesApi from "../api-client";
import type { CreateBranchBody, UpdateBranchBody } from "../schema";

/**
 * The shop's branches and quota, with one change at a time. A failed load is
 * `error` (shown inline with retry); a failed change is a toast with the
 * server's reason (quota full, open tables, ...).
 */
export function useBranches(tenantId: string) {
  const router = useRouter();
  const toast = useToast();
  const { data, error, reload } = useLiveQuery(`branches:${tenantId}`, (signal) => branchesApi.fetchBranches(tenantId, signal), null, 60_000);
  const [busy, setBusy] = useState(false);

  /** Runs `change`; resolves true on success. Reloads the list and the nav either way. */
  const run = useCallback(
    async (change: () => Promise<unknown>, done: string): Promise<boolean> => {
      setBusy(true);
      try {
        await change();
        toast.success(done);
        return true;
      } catch (err) {
        toast.error("ทำรายการไม่สำเร็จ", err instanceof Error ? err.message : undefined);
        return false;
      } finally {
        setBusy(false);
        reload();
        // Branch names and the branch switcher come from the server layout.
        router.refresh();
      }
    },
    [toast, reload, router],
  );

  return {
    data,
    error,
    reload,
    busy,
    create: (body: CreateBranchBody) => run(() => branchesApi.createBranch(tenantId, body), `เพิ่มสาขา “${body.name.trim()}” แล้ว`),
    update: (branchId: string, body: UpdateBranchBody) => run(() => branchesApi.updateBranch(tenantId, branchId, body), "บันทึกแล้ว"),
    setActive: (branchId: string, active: boolean) =>
      run(() => branchesApi.setBranchActive(tenantId, branchId, active), active ? "เปิดใช้สาขาแล้ว" : "ปิดสาขาแล้ว"),
  };
}
