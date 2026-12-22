import { route } from "@/lib/api/route";
import { BillingPolicyBody, BranchParams } from "@/modules/branch-settings/schema";
import { getBranchBilling, setBranchBilling } from "@/modules/branch-settings/server/billing-service";

/** GET /api/v1/branches/:branchId/billing — VAT, service charge, pay timing, payment methods. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchBilling(supabase, params.branchId));

/** PUT /api/v1/branches/:branchId/billing — replace the branch's bill policy (branch.settings). */
export const PUT = route({ params: BranchParams, body: BillingPolicyBody }, ({ supabase, params, body }) =>
  setBranchBilling(supabase, params.branchId, body),
);
