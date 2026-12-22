import { api } from "@/lib/api/client";
import type { KitchenItem, UpdateItemBody } from "./schema";

export const fetchKitchenItems = (branchId: string, station?: string, signal?: AbortSignal) =>
  api<KitchenItem[]>(`/branches/${branchId}/kitchen-items${station ? `?station=${encodeURIComponent(station)}` : ""}`, { signal });

export const updateKitchenItem = (itemId: string, body: UpdateItemBody) =>
  api<{ id: string; status: string; statusAt: string }>(`/order-items/${itemId}`, { method: "PATCH", body });
