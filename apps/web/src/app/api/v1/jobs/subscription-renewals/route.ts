import { job } from "@/lib/api/jobs";
import { omiseReady } from "@/lib/omise/api";
import { renewSubscriptions } from "@/modules/subscription/server/subscription-service";

/** GET /api/v1/jobs/subscription-renewals — once a day: settle undecided plan payments, charge cards due. */
export const GET = job(async () => (omiseReady() ? renewSubscriptions() : { skipped: "payments are off" }));
