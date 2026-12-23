import { route } from "@/lib/api/route";
import { JobParams, ReprintBody } from "@/modules/printing/schema";
import { reprintJob } from "@/modules/printing/server/printing-service";

/** POST /api/v1/print-jobs/:jobId/reprint — print a slip again on its printer. */
export const POST = route({ params: JobParams, body: ReprintBody }, ({ supabase, params, body }) =>
  reprintJob(supabase, params.jobId, body.again),
);
