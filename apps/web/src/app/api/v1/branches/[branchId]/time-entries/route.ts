import { route } from "@/lib/api/route";
import { BranchParams, NewEntryBody } from "@/modules/shifts/schema";
import { saveEntry } from "@/modules/shifts/server/shift-service";

/** POST /api/v1/branches/:branchId/time-entries — add hours someone forgot to clock, with a reason. */
export const POST = route({ params: BranchParams, body: NewEntryBody }, ({ supabase, params, body }) =>
  saveEntry(supabase, params.branchId, { userId: body.userId }, body));
