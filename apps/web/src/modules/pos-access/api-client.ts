import { api } from "@/lib/api/client";
import type { AddPinStaffBody } from "./schema";

export const registerThisDevice = (branchId: string, name: string) =>
  api<{ id: string }>(`/branches/${branchId}/pos-devices`, { method: "POST", body: { name } });
export const revokeDevice = (deviceId: string) => api<{ id: string }>(`/pos-devices/${deviceId}`, { method: "DELETE" });
export const addPinStaff = (branchId: string, body: AddPinStaffBody) =>
  api<{ userId: string }>(`/branches/${branchId}/pin-staff`, { method: "POST", body });
export const resetPin = (userId: string, pin: string) => api<{ userId: string }>(`/pin-staff/${userId}/pin`, { method: "PUT", body: { pin } });
export const removePinStaff = (userId: string) => api<{ userId: string }>(`/pin-staff/${userId}`, { method: "DELETE" });
export const pinLogin = (userId: string, pin: string) =>
  api<{ next: string }>(`/pos-login`, { method: "POST", body: { userId, pin } });
