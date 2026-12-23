"use client";
import { useMemo } from "react";
import { api } from "@/lib/api/client";
import { refuseInPreview } from "@/lib/preview";
import type { QrSource } from "@/modules/qr-order/api-client";
import { QrOrderView } from "@/modules/qr-order/qr-order-screen";

/** The QR ordering page of one table, reading through staff access; ordering is refused. */
export function MenuPreview({ branchId, tableId }: { branchId: string; tableId: string }) {
  const source = useMemo((): QrSource => {
    const read = <T,>(part: string) => (signal?: AbortSignal) => api<T>(`/branches/${branchId}/customer-view/${part}?tableId=${tableId}`, { signal });
    return { key: `preview:${tableId}`, menu: read("menu"), orders: read("orders"), promo: read("promo"), place: refuseInPreview, setPromo: refuseInPreview };
  }, [branchId, tableId]);
  return <QrOrderView source={source} />;
}
