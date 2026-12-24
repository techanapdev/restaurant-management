import { route } from "@/lib/api/route";
import { ShiftBody, ShiftParams } from "@/modules/shifts/schema";
import { deleteShift, saveShift } from "@/modules/shifts/server/shift-service";

/** PUT /api/v1/branches/:branchId/shifts/:shiftId — change a planned shift. */
export const PUT = route({ params: ShiftParams, body: ShiftBody }, ({ supabase, params, body }) => saveShift(supabase, params.branchId, params.shiftId, body));

/** DELETE /api/v1/branches/:branchId/shifts/:shiftId — take it off the plan; hours worked stay. */
export const DELETE = route({ params: ShiftParams }, ({ supabase, params }) => deleteShift(supabase, params.branchId, params.shiftId));
