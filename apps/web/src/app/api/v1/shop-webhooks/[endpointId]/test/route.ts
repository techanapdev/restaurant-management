import { route } from "@/lib/api/route";
import { sendWebhooks } from "@/lib/webhooks/send";
import { EndpointParams } from "@/modules/connections/schema";
import { testWebhook } from "@/modules/connections/server/connection-service";

/** POST /api/v1/shop-webhooks/:endpointId/test — send a trial message now (owner). */
export const POST = route({ params: EndpointParams }, async ({ supabase, params }) => {
  const queued = await testWebhook(supabase, params.endpointId);
  await sendWebhooks(); // the person waits to see whether it arrived
  return queued;
});
