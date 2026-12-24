import { route } from "@/lib/api/route";
import { ImportParams } from "@/modules/imports/schema";
import { closeImport } from "@/modules/imports/server/import-service";

/** POST /api/v1/imports/:importId/close — finish or cancel; its files and waiting rows are deleted. */
export const POST = route({ params: ImportParams }, ({ supabase, params }) => closeImport(supabase, params.importId));
