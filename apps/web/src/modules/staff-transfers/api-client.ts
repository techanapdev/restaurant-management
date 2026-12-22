import { api } from "@/lib/api/client";
import type { DecideTransferBody, RequestTransferBody, StaffTransfersData } from "./schema";

const base = (tenantId: string) => `/tenants/${tenantId}/staff-transfers`;

export const fetchStaffTransfers = (tenantId: string, signal?: AbortSignal) =>
  api<StaffTransfersData>(base(tenantId), { signal });

export const requestTransfer = (tenantId: string, body: RequestTransferBody) =>
  api<{ id: string }>(base(tenantId), { method: "POST", body });

export const decideTransfer = (tenantId: string, requestId: string, body: DecideTransferBody) =>
  api<{ id: string }>(`${base(tenantId)}/${requestId}/decision`, { method: "POST", body });

export const cancelTransfer = (tenantId: string, requestId: string) =>
  api<{ id: string }>(`${base(tenantId)}/${requestId}/cancel`, { method: "POST" });
