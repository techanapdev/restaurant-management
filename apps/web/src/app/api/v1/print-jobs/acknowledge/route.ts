import { route } from "@/lib/api/route";
import { AcknowledgeBody } from "@/modules/printing/schema";
import { acknowledgeJobs } from "@/modules/printing/server/printing-service";

/** POST /api/v1/print-jobs/acknowledge — staff dealt with these slips themselves; unprinted ones are dropped. */
export const POST = route({ body: AcknowledgeBody }, ({ supabase, body }) =>
  acknowledgeJobs(supabase, body.jobIds),
);
