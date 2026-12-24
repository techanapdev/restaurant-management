import { api } from "@/lib/api/client";
import type { BranchConnection, NoticeBody, SystemStatus } from "./schema";

export const fetchStatus = (signal?: AbortSignal) => api<SystemStatus>("/status", { signal });
export const fetchConnection = (branchId: string, signal?: AbortSignal) => api<BranchConnection>(`/branches/${branchId}/connection`, { signal });
export const addNotice = (body: NoticeBody) => api<{ id: string }>("/system-notices", { method: "POST", body });
export const updateNotice = (id: string, body: NoticeBody) => api<{ id: string }>(`/system-notices/${id}`, { method: "PUT", body });
