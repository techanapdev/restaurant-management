import { api } from "@/lib/api/client";
import type { PickupAction, PickupDisplay, PickupSettings, PickupSettingsBody, PickupTicket } from "./schema";

export const getPickupQueue = (branchId: string, signal?: AbortSignal) => api<PickupTicket[]>(`/branches/${branchId}/pickup`, { signal });
export const getPickupTicket = (orderId: string) => api<PickupTicket | null>(`/pickup/${orderId}`);
export const pickupAction = (orderId: string, action: PickupAction) => api<{ state: string }>(`/pickup/${orderId}`, { method: "POST", body: { action } });

export const savePickupSettings = (branchId: string, body: PickupSettingsBody) =>
  api<PickupSettings>(`/branches/${branchId}/pickup-settings`, { method: "PUT", body });
/** A new screen link; the old one stops working. */
export const replaceDisplayLink = (branchId: string) => api<PickupSettings>(`/branches/${branchId}/pickup-settings`, { method: "POST" });

export const getPickupDisplay = (token: string, signal?: AbortSignal) => api<PickupDisplay>(`/pickup-display/${token}`, { signal });
