import { publicRoute } from "@/lib/api/route";
import { FinishJobBody, JobParams } from "@/modules/printing/schema";
import { bridgeFinish } from "@/modules/printing/server/printing-service";

/** POST /api/v1/print-bridge/jobs/:jobId — the bridge reports a job printed (or why not). */
export const POST = publicRoute({ params: JobParams, body: FinishJobBody }, ({ supabase, headers, params, body }) =>
  bridgeFinish(supabase, headers, params.jobId, body.ok, body.error),
);
