import { route } from "@/lib/api/route";
import { SegmentBody } from "@/lib/members/segment-schema";
import { PromotionParams } from "@/modules/line/schema";
import { couponStatus, queueCoupons } from "@/modules/line/server/coupon-service";

/** GET /api/v1/promotions/:promotionId/line-coupons — who can get it by LINE and how sending is going (promo.manage). */
export const GET = route({ params: PromotionParams, query: SegmentBody }, ({ supabase, params, query }) => couponStatus(supabase, params.promotionId, query));

/** POST /api/v1/promotions/:promotionId/line-coupons — issue a coupon to each member of the group who may get one and queue the messages. */
export const POST = route({ params: PromotionParams, body: SegmentBody }, ({ supabase, params, body }) => queueCoupons(supabase, params.promotionId, body));
