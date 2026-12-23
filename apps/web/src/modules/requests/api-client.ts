import { api } from "@/lib/api/client";
import type { RequestStatus } from "./constants";

export const setRequestStatus = (id: string, status: RequestStatus) =>
  api<{ status: RequestStatus }>(`/requests/${id}`, { method: "PATCH", body: { status } });
export const takeRequest = (id: string) => api<{ id: string }>(`/requests/${id}/take`, { method: "POST" });
