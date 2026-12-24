import { route } from "@/lib/api/route";
import { EntryBody, EntryParams } from "@/modules/shifts/schema";
import { saveEntry } from "@/modules/shifts/server/shift-service";

/** PUT /api/v1/branches/:branchId/time-entries/:entryId — correct hours, with a reason. */
export const PUT = route({ params: EntryParams, body: EntryBody }, ({ supabase, params, body }) => saveEntry(supabase, params.branchId, { id: params.entryId }, body));
