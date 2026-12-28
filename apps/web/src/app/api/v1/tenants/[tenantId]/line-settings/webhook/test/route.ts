import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/line/schema";
import { testLineWebhook } from "@/modules/line/server/setup-service";

/** POST /api/v1/tenants/:tenantId/line-settings/webhook/test — have LINE send a signed test event to the shop's webhook (owner). */
export const POST = route({ params: TenantParams }, ({ supabase, params }) => testLineWebhook(supabase, params.tenantId));
