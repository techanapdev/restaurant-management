import { route } from "@/lib/api/route";
import { PromotionBody, PromotionParams } from "@/modules/promotions/schema";
import { updatePromotion } from "@/modules/promotions/server/promotions-service";

/** PUT /api/v1/promotions/:promotionId — edit a promotion; its type stays (promo.manage). */
export const PUT = route({ params: PromotionParams, body: PromotionBody }, ({ supabase, params, body }) =>
  updatePromotion(supabase, params.promotionId, body),
);
