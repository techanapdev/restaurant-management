import { route } from "@/lib/api/route";
import { BillParams, DiscountBody } from "@/modules/checkout/schema";
import { setDiscount } from "@/modules/checkout/server/checkout-service";

/** PUT /api/v1/bills/:billId/discount — set the bill discount (managers; reason required). */
export const PUT = route({ params: BillParams, body: DiscountBody }, ({ supabase, params, body }) =>
  setDiscount(supabase, params.billId, body),
);
