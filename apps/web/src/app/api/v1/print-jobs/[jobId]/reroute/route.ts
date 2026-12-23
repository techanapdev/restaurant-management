import { route } from "@/lib/api/route";
import { JobParams, RerouteBody } from "@/modules/printing/schema";
import { rerouteJob } from "@/modules/printing/server/printing-service";

/** POST /api/v1/print-jobs/:jobId/reroute — print a slip on another of the branch's printers. */
export const POST = route({ params: JobParams, body: RerouteBody }, ({ supabase, params, body }) =>
  rerouteJob(supabase, params.jobId, body.printer),
);
