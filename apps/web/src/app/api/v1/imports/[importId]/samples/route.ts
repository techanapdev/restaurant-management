import { route } from "@/lib/api/route";
import { ImportParams } from "@/modules/imports/schema";
import { importSamples } from "@/modules/imports/server/import-service";

/** GET /api/v1/imports/:importId/samples — a few rows as they will be brought in, phones masked. */
export const GET = route({ params: ImportParams }, ({ supabase, params }) => importSamples(supabase, params.importId));
