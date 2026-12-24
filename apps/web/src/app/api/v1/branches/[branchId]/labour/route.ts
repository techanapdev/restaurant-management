import { route } from "@/lib/api/route";
import { BranchParams, DaysQuery } from "@/modules/shifts/schema";
import { branchLabour } from "@/modules/shifts/server/shift-service";

/** GET /api/v1/branches/:branchId/labour?from=&to= — labour cost next to sales, per day and person (up to 92 days). */
export const GET = route({ params: BranchParams, query: DaysQuery }, ({ supabase, params, query }) => branchLabour(supabase, params.branchId, query));
