import { api } from "@/lib/api/client";
import type { BranchWatch, WatchBody } from "./schema";

export const getWatch = (branchId: string, signal?: AbortSignal) => api<BranchWatch>(`/branches/${branchId}/staff-alerts`, { signal });
export const saveWatch = (branchId: string, body: WatchBody) => api<WatchBody>(`/branches/${branchId}/staff-alerts`, { method: "PUT", body });
export const checkAlert = (alertId: string) => api<{ id: string }>(`/staff-alerts/${alertId}/check`, { method: "POST" });
