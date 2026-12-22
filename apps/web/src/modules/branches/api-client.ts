import { api } from "@/lib/api/client";
import type { BranchesOverview, CreateBranchBody, UpdateBranchBody } from "./schema";

const base = (tenantId: string) => `/tenants/${tenantId}/branches`;

export const fetchBranches = (tenantId: string, signal?: AbortSignal) => api<BranchesOverview>(base(tenantId), { signal });
export const createBranch = (tenantId: string, body: CreateBranchBody) =>
  api<{ id: string; code: string; name: string }>(base(tenantId), { method: "POST", body });
export const updateBranch = (tenantId: string, branchId: string, body: UpdateBranchBody) =>
  api<{ id: string; name: string }>(`${base(tenantId)}/${branchId}`, { method: "PATCH", body });
export const setBranchActive = (tenantId: string, branchId: string, active: boolean) =>
  api<{ id: string; active: boolean }>(`${base(tenantId)}/${branchId}/active`, { method: "PUT", body: { active } });
