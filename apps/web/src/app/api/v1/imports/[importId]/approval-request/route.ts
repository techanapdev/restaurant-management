import { route } from "@/lib/api/route";
import { ImportParams } from "@/modules/imports/schema";
import { askApproval } from "@/modules/imports/server/import-service";

/** POST /api/v1/imports/:importId/approval-request — tell the owner it is ready to look at. */
export const POST = route({ params: ImportParams }, ({ supabase, params }) => askApproval(supabase, params.importId));
