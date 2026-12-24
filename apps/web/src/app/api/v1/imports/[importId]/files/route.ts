import { route } from "@/lib/api/route";
import { ImportFilesBody, ImportParams } from "@/modules/imports/schema";
import { saveFiles } from "@/modules/imports/server/import-service";

/** PUT /api/v1/imports/:importId/files — use these uploads from the private bucket. */
export const PUT = route({ params: ImportParams, body: ImportFilesBody }, ({ supabase, params, body }) =>
  saveFiles(supabase, params.importId, body));
