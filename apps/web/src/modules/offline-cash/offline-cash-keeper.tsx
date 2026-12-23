"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useServiceWorker } from "@/hooks/use-service-worker";
import { useOrderQueue } from "@/modules/pos/hooks/use-order-queue";
import { offlineCash } from "./lib/offline-cash";
import { offlineCashPath } from "./lib/paths";

/**
 * Runs on every full-screen page of the branch (POS, floor, checkout) for people
 * who take payments: keeps the snapshot and the pages needed offline on this
 * device, and sends waiting payments. Shows nothing.
 */
export function OfflineCashKeeper({ userId, tenantId, branchId }: { userId: string; tenantId: string; branchId: string }) {
  useServiceWorker();
  const { pending, rejected } = useOrderQueue();
  const pathname = usePathname();

  useEffect(() => {
    if (window.top !== window.self) return; // the customer view shows pages in a frame
    return offlineCash().start({ userId, tenantId, branchId });
  }, [userId, tenantId, branchId]);

  useEffect(() => {
    void offlineCash().ordersChanged().catch(() => {});
  }, [pending, rejected, pathname]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !navigator.onLine) return;
    const urls = [offlineCashPath({ tenantId, branchId }), `/t/${tenantId}/b/${branchId}/pos`];
    void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "keep", urls }));
  }, [tenantId, branchId]);
  return null;
}
