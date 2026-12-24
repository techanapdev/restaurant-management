import { api } from "@/lib/api/client";
import type { BillingBody, ReceiptPage, ReceivedBody } from "./schema";

export const setBilling = (tenantId: string, body: BillingBody) => api<{ tenantId: string }>(`/tenants/${tenantId}/partner-billing`, { method: "PUT", body });
export const markReceived = (tenantId: string, body: ReceivedBody) => api<{ dueOn: string }>(`/tenants/${tenantId}/partner-billing/received`, { method: "POST", body });
export const cancelReceipt = (receiptId: string, reason: string) => api<{ id: string }>(`/partner-receipts/${receiptId}/cancel`, { method: "POST", body: { reason } });
export const listReceipts = (partnerId: string, q: { shop?: string; page: number; size: number }) =>
  api<ReceiptPage>(`/partners/${partnerId}/receipts?${new URLSearchParams({ ...(q.shop && { shop: q.shop }), page: String(q.page), size: String(q.size) })}`);
