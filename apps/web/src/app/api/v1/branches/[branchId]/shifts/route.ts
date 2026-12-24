import { route } from "@/lib/api/route";
import { BranchParams, ShiftBody, WeekQuery } from "@/modules/shifts/schema";
import { saveShift, shiftWeek } from "@/modules/shifts/server/shift-service";

/** GET /api/v1/branches/:branchId/shifts?week= — people, planned shifts and hours of the week starting that day (shift.manage). */
export const GET = route({ params: BranchParams, query: WeekQuery }, ({ supabase, params, query }) => shiftWeek(supabase, params.branchId, query.week));

/** POST /api/v1/branches/:branchId/shifts — plan a shift. */
export const POST = route({ params: BranchParams, body: ShiftBody }, ({ supabase, params, body }) => saveShift(supabase, params.branchId, null, body));
