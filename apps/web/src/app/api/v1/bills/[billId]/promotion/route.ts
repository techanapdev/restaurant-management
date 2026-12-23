import { route } from "@/lib/api/route";
import { BillParams, PromoCodeBody } from "@/modules/checkout/schema";
import { applyPromoCode, removePromo } from "@/modules/checkout/server/checkout-service";

/** PUT /api/v1/bills/:billId/promotion — apply a promotion code, coupon or referral code (bill.settle). */
export const PUT = route({ params: BillParams, body: PromoCodeBody }, ({ supabase, params, body }) =>
  applyPromoCode(supabase, params.billId, body.code),
);

/** DELETE /api/v1/bills/:billId/promotion — take the promotion off. */
export const DELETE = route({ params: BillParams }, ({ supabase, params }) => removePromo(supabase, params.billId));
