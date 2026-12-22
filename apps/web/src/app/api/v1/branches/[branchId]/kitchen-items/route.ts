import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { KitchenQuery } from "@/modules/kitchen/schema";
import { listKitchenItems } from "@/modules/kitchen/server/kitchen-service";

/** GET /api/v1/branches/:branchId/kitchen-items?station=hot — open kitchen work, oldest first. */
export const GET = route({ params: BranchParams, query: KitchenQuery }, ({ supabase, params, query }) =>
  listKitchenItems(supabase, params.branchId, query.station),
);
