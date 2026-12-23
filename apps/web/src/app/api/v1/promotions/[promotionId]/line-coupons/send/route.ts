import { z } from "zod";
import { route } from "@/lib/api/route";
import { PromotionParams } from "@/modules/line/schema";
import { sendCoupons } from "@/modules/line/server/coupon-service";

/** POST /api/v1/promotions/:promotionId/line-coupons/send — send the next queued messages (promo.manage). */
export const POST = route({ params: PromotionParams, body: z.object({ retryFailed: z.boolean().default(false) }) },
  ({ supabase, params, body }) => sendCoupons(supabase, params.promotionId, body.retryFailed));
