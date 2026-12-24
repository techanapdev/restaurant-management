import { route } from "@/lib/api/route";
import { sendWebhooks } from "@/lib/webhooks/send";
import { DeliveryParams } from "@/modules/connections/schema";
import { resendDelivery } from "@/modules/connections/server/connection-service";

/** POST /api/v1/webhook-deliveries/:deliveryId/resend — send one that gave up again (owner). */
export const POST = route({ params: DeliveryParams }, async ({ supabase, params }) => {
  const queued = await resendDelivery(supabase, params.deliveryId);
  await sendWebhooks();
  return queued;
});
