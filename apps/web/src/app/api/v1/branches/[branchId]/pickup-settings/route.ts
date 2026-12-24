import { route } from "@/lib/api/route";
import { BranchParams, PickupSettingsBody } from "@/modules/pickup/schema";
import { replaceDisplayLink, setPickupSettings } from "@/modules/pickup/server/pickup-service";

/** PUT /api/v1/branches/:branchId/pickup-settings — queue numbers for counter orders on or off (branch.settings). */
export const PUT = route({ params: BranchParams, body: PickupSettingsBody }, ({ supabase, params, body }) =>
  setPickupSettings(supabase, params.branchId, body.enabled));

/** POST /api/v1/branches/:branchId/pickup-settings — a new customer-screen link; the old one stops working. */
export const POST = route({ params: BranchParams }, ({ supabase, params }) => replaceDisplayLink(supabase, params.branchId));
