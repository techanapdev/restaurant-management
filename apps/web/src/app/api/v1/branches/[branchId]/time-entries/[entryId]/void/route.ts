import { route } from "@/lib/api/route";
import { EntryParams, VoidEntryBody } from "@/modules/shifts/schema";
import { voidEntry } from "@/modules/shifts/server/shift-service";

/** POST /api/v1/branches/:branchId/time-entries/:entryId/void — take out hours clocked by mistake, with a reason. */
export const POST = route({ params: EntryParams, body: VoidEntryBody }, ({ supabase, params, body }) => voidEntry(supabase, params.branchId, params.entryId, body.reason));
