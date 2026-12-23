import { route } from "@/lib/api/route";
import { AddCodeBody, PromotionParams } from "@/modules/promotions/schema";
import { addCode } from "@/modules/promotions/server/promotions-service";

/** POST /api/v1/promotions/:promotionId/codes — a shared code for a code promotion (promo.manage). */
export const POST = route({ params: PromotionParams, body: AddCodeBody }, ({ supabase, params, body }) =>
  addCode(supabase, params.promotionId, body),
);
