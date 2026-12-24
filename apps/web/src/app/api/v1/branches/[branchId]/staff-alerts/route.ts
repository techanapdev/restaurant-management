import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { WatchBody } from "@/modules/staff-alerts/schema";
import { getBranchWatch, setBranchWatch } from "@/modules/staff-alerts/server/alert-service";

/** GET /api/v1/branches/:branchId/staff-alerts — unusual cancels, discounts and drawers, and the limits (report.read). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchWatch(supabase, params.branchId));

/** PUT — when to alert (branch.settings). */
export const PUT = route({ params: BranchParams, body: WatchBody }, ({ supabase, params, body }) => setBranchWatch(supabase, params.branchId, body));
