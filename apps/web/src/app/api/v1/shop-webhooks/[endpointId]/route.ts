import { route } from "@/lib/api/route";
import { ActiveBody, EndpointParams } from "@/modules/connections/schema";
import { deleteWebhook, setWebhookActive } from "@/modules/connections/server/connection-service";

/** PUT /api/v1/shop-webhooks/:endpointId — pause or go on (owner). */
export const PUT = route({ params: EndpointParams, body: ActiveBody }, ({ supabase, params, body }) => setWebhookActive(supabase, params.endpointId, body.active));

/** DELETE /api/v1/shop-webhooks/:endpointId — stop and forget the address, its secret and its history (owner). */
export const DELETE = route({ params: EndpointParams }, ({ supabase, params }) => deleteWebhook(supabase, params.endpointId));
