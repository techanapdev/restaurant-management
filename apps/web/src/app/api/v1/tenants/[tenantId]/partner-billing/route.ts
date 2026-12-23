import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { BillingBody } from "@/modules/partner-home/schema";
import { setBilling } from "@/modules/partner-home/server/partner-home-service";

/** PUT /api/v1/tenants/:tenantId/partner-billing — what this shop pays its partner, and when next (the partner's team). */
export const PUT = route({ params: TenantParams, body: BillingBody }, ({ supabase, params, body }) => setBilling(supabase, params.tenantId, body));
