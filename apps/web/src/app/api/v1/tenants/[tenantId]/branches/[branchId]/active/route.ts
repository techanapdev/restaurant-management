import { route } from "@/lib/api/route";
import { BranchActiveBody, TenantBranchParams } from "@/modules/branches/schema";
import { setBranchActive } from "@/modules/branches/server/branches-service";

/**
 * PUT /api/v1/tenants/:tenantId/branches/:branchId/active — close or reopen a branch
 * (brand-wide branch.manage). Reopening counts against the quota; closing is refused
 * for the last branch or one with open tables/bills.
 */
export const PUT = route({ params: TenantBranchParams, body: BranchActiveBody }, ({ supabase, params, body }) =>
  setBranchActive(supabase, params.tenantId, params.branchId, body),
);
