import { route } from "@/lib/api/route";
import { BillParams, MergeBillBody } from "@/modules/checkout/schema";
import { mergeBills } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/merge — put another unpaid bill of the party back into this one. */
export const POST = route({ params: BillParams, body: MergeBillBody }, ({ supabase, params, body }) =>
  mergeBills(supabase, params.billId, body.sourceBillId),
);
