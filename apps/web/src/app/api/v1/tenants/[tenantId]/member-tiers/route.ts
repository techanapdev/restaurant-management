import { route } from "@/lib/api/route";
import { TenantParams, TierBody } from "@/modules/tiers/schema";
import { createTier } from "@/modules/tiers/server/tiers-service";

/** POST /api/v1/tenants/:tenantId/member-tiers — add a member level (promo.manage). */
export const POST = route({ params: TenantParams, body: TierBody }, ({ supabase, params, body }) => createTier(supabase, params.tenantId, body));
