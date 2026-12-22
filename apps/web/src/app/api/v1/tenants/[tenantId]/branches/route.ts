import { route } from "@/lib/api/route";
import { CreateBranchBody, TenantParams } from "@/modules/branches/schema";
import { createBranch, getBranchesOverview } from "@/modules/branches/server/branches-service";

/** GET /api/v1/tenants/:tenantId/branches — branches with the plan's quota (brand-wide branch.manage). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getBranchesOverview(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/branches — add a branch within the quota (brand-wide branch.manage). */
export const POST = route({ params: TenantParams, body: CreateBranchBody }, ({ supabase, params, body }) =>
  createBranch(supabase, params.tenantId, body),
);
