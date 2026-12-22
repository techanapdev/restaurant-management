import { route } from "@/lib/api/route";
import { TenantBranchParams, UpdateBranchBody } from "@/modules/branches/schema";
import { updateBranch } from "@/modules/branches/server/branches-service";

/** PATCH /api/v1/tenants/:tenantId/branches/:branchId — rename / set the address (brand-wide branch.manage). */
export const PATCH = route({ params: TenantBranchParams, body: UpdateBranchBody }, ({ supabase, params, body }) =>
  updateBranch(supabase, params.tenantId, params.branchId, body),
);
