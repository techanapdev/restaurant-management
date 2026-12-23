import { api } from "@/lib/api/client";
import type { PlaceQrOrderBody, QrMenu, QrOrderLine, QrPromo, QrPromoResult } from "./schema";

export const fetchQrMenu = (token: string, signal?: AbortSignal) => api<QrMenu>(`/qr/${token}/menu`, { signal });

export const fetchQrOrders = (token: string, signal?: AbortSignal) => api<QrOrderLine[]>(`/qr/${token}/orders`, { signal });

export const placeQrOrder = (token: string, body: PlaceQrOrderBody) =>
  api<{ orderId: string; inserted: boolean }>(`/qr/${token}/orders`, { method: "POST", body });

export const fetchQrPromo = (token: string, signal?: AbortSignal) => api<QrPromo>(`/qr/${token}/promo`, { signal });

export const setQrPromoCode = (token: string, code: string | null) =>
  api<QrPromoResult>(`/qr/${token}/promo`, { method: "PUT", body: { code } });
