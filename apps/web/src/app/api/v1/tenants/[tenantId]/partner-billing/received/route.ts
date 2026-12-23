import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { ReceivedBody } from "@/modules/partner-home/schema";
import { markReceived } from "@/modules/partner-home/server/partner-home-service";

/** POST /api/v1/tenants/:tenantId/partner-billing/received — the shop paid this round; the next one follows (the partner's team). */
export const POST = route({ params: TenantParams, body: ReceivedBody }, ({ supabase, params, body }) => markReceived(supabase, params.tenantId, body.dueOn));
