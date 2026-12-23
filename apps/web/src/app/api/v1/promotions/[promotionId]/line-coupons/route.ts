import { route } from "@/lib/api/route";
import { PromotionParams } from "@/modules/line/schema";
import { couponStatus, queueCoupons } from "@/modules/line/server/coupon-service";

/** GET /api/v1/promotions/:promotionId/line-coupons — who can get it by LINE and how sending is going (promo.manage). */
export const GET = route({ params: PromotionParams }, ({ supabase, params }) => couponStatus(supabase, params.promotionId));

/** POST /api/v1/promotions/:promotionId/line-coupons — issue a coupon to each member who may get one and queue the messages. */
export const POST = route({ params: PromotionParams }, ({ supabase, params }) => queueCoupons(supabase, params.promotionId));
