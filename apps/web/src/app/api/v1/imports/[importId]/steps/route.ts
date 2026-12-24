import { route } from "@/lib/api/route";
import { ImportParams, ImportStepBody } from "@/modules/imports/schema";
import { takeStep } from "@/modules/imports/server/import-service";

/** The worker gives up after 5 minutes. */
export const maxDuration = 300;

/** POST /api/v1/imports/:importId/steps — look at the files, check them, or bring in one kind of data. */
export const POST = route({ params: ImportParams, body: ImportStepBody }, ({ supabase, params, body }) =>
  takeStep(supabase, params.importId, body));
