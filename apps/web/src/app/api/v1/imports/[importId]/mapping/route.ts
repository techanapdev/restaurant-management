import { route } from "@/lib/api/route";
import { ImportMappingBody, ImportParams } from "@/modules/imports/schema";
import { saveMapping } from "@/modules/imports/server/import-service";

/** PUT /api/v1/imports/:importId/mapping — which column, branch and payment is which. */
export const PUT = route({ params: ImportParams, body: ImportMappingBody }, ({ supabase, params, body }) =>
  saveMapping(supabase, params.importId, body));
