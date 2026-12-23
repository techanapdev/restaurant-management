import { route } from "@/lib/api/route";
import { ReferralBody, TenantParams } from "@/modules/promotions/schema";
import { saveReferral } from "@/modules/promotions/server/promotions-service";

/** PUT /api/v1/tenants/:tenantId/referral-program — referral settings (promo.manage). */
export const PUT = route({ params: TenantParams, body: ReferralBody }, ({ supabase, params, body }) =>
  saveReferral(supabase, params.tenantId, body),
);
