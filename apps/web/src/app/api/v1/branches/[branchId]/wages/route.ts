import { route } from "@/lib/api/route";
import { BranchParams, WageBody } from "@/modules/shifts/schema";
import { setWage } from "@/modules/shifts/server/shift-service";

/** PUT /api/v1/branches/:branchId/wages — what someone is paid from a day on (only people ranked below you). */
export const PUT = route({ params: BranchParams, body: WageBody }, ({ supabase, params, body }) => setWage(supabase, params.branchId, body));
