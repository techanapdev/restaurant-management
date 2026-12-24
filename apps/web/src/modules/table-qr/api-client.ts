import { api } from "@/lib/api/client";
import type { BranchQr, DecideOrderBody, QrSettingsBody, SessionQr, WaitingOrder } from "./schema";

export const getBranchQr = (branchId: string) => api<BranchQr>(`/branches/${branchId}/qr-settings`);
export const saveBranchQr = (branchId: string, body: QrSettingsBody) =>
  api<BranchQr>(`/branches/${branchId}/qr-settings`, { method: "PUT", body });

export const getSessionQr = (sessionId: string, signal?: AbortSignal) => api<SessionQr>(`/table-sessions/${sessionId}/qr`, { signal });
/** A new code for the visit; earlier ones stop working. */
export const rotateSessionQr = (sessionId: string) => api<SessionQr>(`/table-sessions/${sessionId}/qr`, { method: "POST" });
export const printSessionQr = (sessionId: string) => api<{ id: string }>(`/table-sessions/${sessionId}/qr/print`, { method: "POST" });

export const getWaitingOrders = (branchId: string, signal?: AbortSignal) => api<WaitingOrder[]>(`/branches/${branchId}/qr-orders`, { signal });
export const decideOrder = (requestId: string, body: DecideOrderBody) =>
  api<{ status: string }>(`/qr-orders/${requestId}`, { method: "POST", body });
