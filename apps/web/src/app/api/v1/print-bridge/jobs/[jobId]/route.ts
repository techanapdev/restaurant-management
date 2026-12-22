import { bridgeKey, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { FinishJobBody, JobParams } from "@/modules/printing/schema";
import { bridgeFinish } from "@/modules/printing/server/printing-service";

const limit = (request: Request) => [{ bucket: "print_bridge" as const, key: bridgeKey(request.headers) }];

/** POST /api/v1/print-bridge/jobs/:jobId — the bridge reports a job printed (or why not). */
export const POST = withRateLimit(limit, publicRoute({ params: JobParams, body: FinishJobBody }, ({ supabase, headers, params, body }) =>
  bridgeFinish(supabase, headers, params.jobId, body.ok, body.error),
));
