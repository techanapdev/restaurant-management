import { job } from "@/lib/api/jobs";
import { purgeWebhooks, runWebhooks } from "@/lib/webhooks/send";

/** GET /api/v1/jobs/webhooks — every minute: messages to other systems that are waiting or due for another try; history over 30 days old goes. */
export const GET = job(async () => ({ ...(await runWebhooks()), purged: await purgeWebhooks() }));
