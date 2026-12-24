import { api } from "@/lib/api/client";
import type { PreorderSettings } from "./constants";
import type { DecideBody, PlacePreorderBody, PreorderDetails, PreorderMenu, StaffPreorder } from "./schema";

// --- Customers (no login) -------------------------------------------------------
export const fetchMenu = (branchId: string, signal?: AbortSignal) => api<PreorderMenu>(`/preorder/${branchId}`, { signal });
export const placePreorder = (branchId: string, body: PlacePreorderBody) =>
  api<{ token: string | null }>(`/preorder/${branchId}`, { method: "POST", body });
export const fetchPreorder = (token: string, signal?: AbortSignal) => api<PreorderDetails>(`/preorder/r/${token}`, { signal });
export const cancelPreorder = (token: string) => api<PreorderDetails>(`/preorder/r/${token}`, { method: "DELETE" });

// --- Staff ------------------------------------------------------------------------
export const fetchBranchPreorders = (branchId: string, signal?: AbortSignal) => api<StaffPreorder[]>(`/branches/${branchId}/preorders`, { signal });
export const decidePreorder = (preorderId: string, body: DecideBody) =>
  api<{ status: "accepted" | "kitchen" | "refused" }>(`/preorders/${preorderId}`, { method: "POST", body });
export const saveSettings = (branchId: string, body: PreorderSettings) =>
  api<{ saved: true }>(`/branches/${branchId}/preorder-settings`, { method: "PUT", body });
