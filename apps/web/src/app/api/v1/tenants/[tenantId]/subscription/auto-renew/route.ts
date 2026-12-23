import { route } from "@/lib/api/route";
import { AutoRenewBody, TenantParams } from "@/modules/subscription/schema";
import { setAutoRenew } from "@/modules/subscription/server/subscription-service";

/** PUT /api/v1/tenants/:tenantId/subscription/auto-renew — charge the saved card each month, or stop (owner). */
export const PUT = route({ params: TenantParams, body: AutoRenewBody }, ({ supabase, params, body }) =>
  setAutoRenew(supabase, params.tenantId, body.on));
