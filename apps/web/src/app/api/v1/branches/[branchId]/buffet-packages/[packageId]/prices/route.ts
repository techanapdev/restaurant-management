import { route } from "@/lib/api/route";
import { BranchPackageParams, BuffetPricesBody } from "@/modules/buffet/schema";
import { setBranchPrices } from "@/modules/buffet/server/buffet-service";

/** PUT /api/v1/branches/:branchId/buffet-packages/:packageId/prices — the branch's own prices (all empty: follow the brand). */
export const PUT = route({ params: BranchPackageParams, body: BuffetPricesBody }, ({ supabase, params, body }) =>
  setBranchPrices(supabase, params.branchId, params.packageId, body),
);
