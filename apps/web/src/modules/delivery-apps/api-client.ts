import { api } from "@/lib/api/client";
import type { DeliveryAppSales, DeliveryAppsBody, DeliveryReportQuery, PayoutData, ReceivedBody, StatementBody } from "./schema";

export const saveApps = (branchId: string, body: DeliveryAppsBody) =>
  api<DeliveryAppsBody>(`/branches/${branchId}/delivery-apps`, { method: "PUT", body });
export const getReport = (branchId: string, q: DeliveryReportQuery) =>
  api<DeliveryAppSales[]>(`/branches/${branchId}/delivery-report?${new URLSearchParams(q)}`);

export const getPayouts = (branchId: string, q: DeliveryReportQuery) =>
  api<PayoutData>(`/branches/${branchId}/delivery-statements?${new URLSearchParams(q)}`);
export const importStatement = (branchId: string, body: StatementBody) =>
  api<{ id: string }>(`/branches/${branchId}/delivery-statements`, { method: "POST", body, timeoutMs: 60_000 });
export const saveReceived = (branchId: string, id: string, body: ReceivedBody) =>
  api<ReceivedBody>(`/branches/${branchId}/delivery-statements/${id}`, { method: "PATCH", body });
export const deleteStatement = (branchId: string, id: string) =>
  api<{ id: string }>(`/branches/${branchId}/delivery-statements/${id}`, { method: "DELETE" });
