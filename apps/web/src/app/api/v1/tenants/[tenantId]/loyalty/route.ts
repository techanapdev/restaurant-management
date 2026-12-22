import { route } from "@/lib/api/route";
import { LoyaltyBody, TenantParams } from "@/modules/discounts/schema";
import { saveLoyalty } from "@/modules/discounts/server/discounts-service";

/** PUT /api/v1/tenants/:tenantId/loyalty — the points program (member.manage). */
export const PUT = route({ params: TenantParams, body: LoyaltyBody }, ({ supabase, params, body }) =>
  saveLoyalty(supabase, params.tenantId, body),
);
