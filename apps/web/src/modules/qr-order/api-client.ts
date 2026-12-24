import { api } from "@/lib/api/client";
import type { PlacedQrOrder, PlaceQrOrderBody, QrMenu, QrOrderLine, QrPromo, QrPromoResult } from "./schema";

/** Where the ordering page gets its data and sends changes: a table's QR, or a preview that sends nothing. */
export interface QrSource {
  /** Identifies the table in query keys. */
  key: string;
  /** Remember the cart on this phone and keep trying to send it (real tables, not previews). */
  keepCart?: boolean;
  menu: (signal?: AbortSignal) => Promise<QrMenu>;
  orders: (signal?: AbortSignal) => Promise<QrOrderLine[]>;
  promo: (signal?: AbortSignal) => Promise<QrPromo>;
  place: (body: PlaceQrOrderBody) => Promise<PlacedQrOrder>;
  setPromo: (code: string | null) => Promise<QrPromoResult>;
}

export const tableSource = (token: string): QrSource => ({
  key: token,
  keepCart: true,
  menu: (signal) => fetchQrMenu(token, signal),
  orders: (signal) => fetchQrOrders(token, signal),
  promo: (signal) => fetchQrPromo(token, signal),
  place: (body) => placeQrOrder(token, body),
  setPromo: (code) => setQrPromoCode(token, code),
});

const fetchQrMenu = (token: string, signal?: AbortSignal) => api<QrMenu>(`/qr/${token}/menu`, { signal });

const fetchQrOrders = (token: string, signal?: AbortSignal) => api<QrOrderLine[]>(`/qr/${token}/orders`, { signal });

const placeQrOrder = (token: string, body: PlaceQrOrderBody) =>
  api<PlacedQrOrder>(`/qr/${token}/orders`, { method: "POST", body });

const fetchQrPromo = (token: string, signal?: AbortSignal) => api<QrPromo>(`/qr/${token}/promo`, { signal });

const setQrPromoCode = (token: string, code: string | null) =>
  api<QrPromoResult>(`/qr/${token}/promo`, { method: "PUT", body: { code } });
