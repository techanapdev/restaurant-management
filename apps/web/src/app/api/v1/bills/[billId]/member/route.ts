import { route } from "@/lib/api/route";
import { BillMemberBody, BillParams } from "@/modules/checkout/schema";
import { setBillMember } from "@/modules/checkout/server/checkout-service";

/** PUT /api/v1/bills/:billId/member — the member who earns (and may redeem) points on this bill. */
export const PUT = route({ params: BillParams, body: BillMemberBody }, ({ supabase, params, body }) =>
  setBillMember(supabase, params.billId, body.customerId),
);
