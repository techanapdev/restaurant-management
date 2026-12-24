import { route } from "@/lib/api/route";
import { NewWebhookBody, TenantParams } from "@/modules/connections/schema";
import { createWebhook } from "@/modules/connections/server/connection-service";

/** POST /api/v1/tenants/:tenantId/webhooks — tell an address about sales; its signing secret is shown this once (owner). */
export const POST = route({ params: TenantParams, body: NewWebhookBody }, ({ supabase, params, body }) => createWebhook(supabase, params.tenantId, body));
