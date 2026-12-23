import { api } from "@/lib/api/client";
import type { PayBody, SubscriptionPayment } from "./schema";

export const pay = (tenantId: string, body: PayBody) =>
  api<SubscriptionPayment>(`/tenants/${tenantId}/subscription/payments`, { method: "POST", body, timeoutMs: 45_000 });
/** The payment as Omise sees it now. */
export const fetchPayment = (paymentId: string, signal?: AbortSignal) => api<SubscriptionPayment>(`/subscription-payments/${paymentId}`, { signal, timeoutMs: 30_000 });
export const setAutoRenew = (tenantId: string, on: boolean) =>
  api<{ on: boolean }>(`/tenants/${tenantId}/subscription/auto-renew`, { method: "PUT", body: { on } });
