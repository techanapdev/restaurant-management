import { route } from "@/lib/api/route";
import { PromotionBody, TenantParams } from "@/modules/promotions/schema";
import { createPromotion } from "@/modules/promotions/server/promotions-service";

/** POST /api/v1/tenants/:tenantId/promotions — a new promotion (promo.manage). */
export const POST = route({ params: TenantParams, body: PromotionBody }, ({ supabase, params, body }) =>
  createPromotion(supabase, params.tenantId, body),
);
