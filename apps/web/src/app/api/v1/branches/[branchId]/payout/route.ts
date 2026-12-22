import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { PayoutBody } from "@/modules/shop/schema";
import { setBranchPayout } from "@/modules/shop/server/shop-service";

/** PUT /api/v1/branches/:branchId/payout — PromptPay / bank account (owner only once the shop is open). */
export const PUT = route({ params: BranchParams, body: PayoutBody }, ({ supabase, params, body }) =>
  setBranchPayout(supabase, params.branchId, body),
);
