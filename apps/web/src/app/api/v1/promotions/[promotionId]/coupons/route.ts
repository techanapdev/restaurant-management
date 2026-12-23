import { route } from "@/lib/api/route";
import { IssueCouponsBody, PromotionParams } from "@/modules/promotions/schema";
import { issueCoupons } from "@/modules/promotions/server/promotions-service";

/** POST /api/v1/promotions/:promotionId/coupons — issue single-use coupons (promo.manage). */
export const POST = route({ params: PromotionParams, body: IssueCouponsBody }, ({ supabase, params, body }) =>
  issueCoupons(supabase, params.promotionId, body.count),
);
