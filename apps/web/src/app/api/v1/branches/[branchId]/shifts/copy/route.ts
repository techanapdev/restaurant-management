import { route } from "@/lib/api/route";
import { BranchParams, WeekQuery } from "@/modules/shifts/schema";
import { copyWeek } from "@/modules/shifts/server/shift-service";

/** POST /api/v1/branches/:branchId/shifts/copy — fill a week with the plan of the week before. */
export const POST = route({ params: BranchParams, body: WeekQuery }, ({ supabase, params, body }) => copyWeek(supabase, params.branchId, body.week));
