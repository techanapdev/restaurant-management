import { route } from "@/lib/api/route";
import { BillParams, RedeemBody } from "@/modules/checkout/schema";
import { redeemPoints } from "@/modules/checkout/server/checkout-service";

/** PUT /api/v1/bills/:billId/points — points to use on this bill (0 takes them off). */
export const PUT = route({ params: BillParams, body: RedeemBody }, ({ supabase, params, body }) =>
  redeemPoints(supabase, params.billId, body.points),
);
