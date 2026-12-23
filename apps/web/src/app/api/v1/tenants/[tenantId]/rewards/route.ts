import { route } from "@/lib/api/route";
import { NewRewardBody, TenantParams } from "@/modules/member-area/schema";
import { createReward } from "@/modules/member-area/server/member-area-service";

/** POST /api/v1/tenants/:tenantId/rewards — offer a coupon promotion for points (promo.manage). */
export const POST = route({ params: TenantParams, body: NewRewardBody }, ({ supabase, params, body }) => createReward(supabase, params.tenantId, body));
