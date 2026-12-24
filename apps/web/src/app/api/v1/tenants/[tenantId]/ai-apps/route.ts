import { route } from "@/lib/api/route";
import { AllowAppBody, TenantParams } from "@/modules/connections/schema";
import { allowApp } from "@/modules/connections/server/oauth-service";

/** POST /api/v1/tenants/:tenantId/ai-apps — let an AI app in; answers where to send the owner next (owner). */
export const POST = route({ params: TenantParams, body: AllowAppBody }, ({ supabase, params, body }) => allowApp(supabase, params.tenantId, body));
