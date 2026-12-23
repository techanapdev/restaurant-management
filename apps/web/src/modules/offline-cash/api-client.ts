import { api } from "@/lib/api/client";
import type { OfflinePaymentBody, OfflinePaymentResult, OfflinePaymentRow, ResolveBody, SnapshotDto } from "./schema";

export const fetchSnapshot = (branchId: string) => api<SnapshotDto>(`/branches/${branchId}/offline-snapshot`);

/** Safe to repeat: the same id always gives the first answer. */
export const sendOfflinePayment = (branchId: string, body: OfflinePaymentBody) =>
  api<OfflinePaymentResult>(`/branches/${branchId}/offline-payments`, { method: "POST", body });

export const fetchOfflinePayments = (branchId: string, signal?: AbortSignal) =>
  api<OfflinePaymentRow[]>(`/branches/${branchId}/offline-payments`, { signal });

export const resolveOfflinePayment = (id: string, body: ResolveBody) =>
  api<OfflinePaymentResult>(`/offline-payments/${id}/resolve`, { method: "POST", body });
