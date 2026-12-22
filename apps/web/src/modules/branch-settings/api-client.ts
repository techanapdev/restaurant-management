import { api } from "@/lib/api/client";
import type { BillingPolicyBody, BranchBillingPolicy } from "./schema";

export const getBilling = (branchId: string) => api<BranchBillingPolicy>(`/branches/${branchId}/billing`);
export const saveBilling = (branchId: string, body: BillingPolicyBody) =>
  api<BranchBillingPolicy>(`/branches/${branchId}/billing`, { method: "PUT", body });
