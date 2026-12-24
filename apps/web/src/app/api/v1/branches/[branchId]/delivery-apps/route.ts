import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { DeliveryAppsBody } from "@/modules/delivery-apps/schema";
import { setDeliveryApps } from "@/modules/delivery-apps/server/delivery-service";

/** PUT /api/v1/branches/:branchId/delivery-apps — the apps this branch takes and their commission (branch.settings). */
export const PUT = route({ params: BranchParams, body: DeliveryAppsBody }, ({ supabase, params, body }) =>
  setDeliveryApps(supabase, params.branchId, body),
);
