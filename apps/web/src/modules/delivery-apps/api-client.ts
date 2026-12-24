import { api } from "@/lib/api/client";
import type { DeliveryAppSales, DeliveryAppsBody, DeliveryReportQuery } from "./schema";

export const saveApps = (branchId: string, body: DeliveryAppsBody) =>
  api<DeliveryAppsBody>(`/branches/${branchId}/delivery-apps`, { method: "PUT", body });
export const getReport = (branchId: string, q: DeliveryReportQuery) =>
  api<DeliveryAppSales[]>(`/branches/${branchId}/delivery-report?${new URLSearchParams(q)}`);
