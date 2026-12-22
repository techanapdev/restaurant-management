import { api } from "@/lib/api/client";
import type { Payout, PayoutBody, Readiness } from "./schema";

export const fetchReadiness = (tenantId: string) => api<Readiness>(`/tenants/${tenantId}/readiness`);
export const openShop = (tenantId: string) => api<Readiness>(`/tenants/${tenantId}/open`, { method: "POST" });
export const setBranchPayout = (branchId: string, body: PayoutBody) =>
  api<Payout>(`/branches/${branchId}/payout`, { method: "PUT", body });
