import { api } from "@/lib/api/client";
import type { PlaceQrOrderBody, QrMenu, QrOrderLine } from "./schema";

export const fetchQrMenu = (token: string, signal?: AbortSignal) => api<QrMenu>(`/qr/${token}/menu`, { signal });

export const fetchQrOrders = (token: string, signal?: AbortSignal) => api<QrOrderLine[]>(`/qr/${token}/orders`, { signal });

export const placeQrOrder = (token: string, body: PlaceQrOrderBody) =>
  api<{ orderId: string; inserted: boolean }>(`/qr/${token}/orders`, { method: "POST", body });
