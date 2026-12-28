import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/line/schema";
import { setLineWebhook } from "@/modules/line/server/setup-service";

/** POST /api/v1/tenants/:tenantId/line-settings/webhook — set the OA's Webhook URL in LINE to this shop's (owner). */
export const POST = route({ params: TenantParams }, ({ supabase, params }) => setLineWebhook(supabase, params.tenantId));
