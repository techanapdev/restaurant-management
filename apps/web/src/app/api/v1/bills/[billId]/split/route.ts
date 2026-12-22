import { route } from "@/lib/api/route";
import { BillParams, SplitBody } from "@/modules/checkout/schema";
import { splitEvenly } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/split — split an unpaid bill into equal bills. */
export const POST = route({ params: BillParams, body: SplitBody }, ({ supabase, params, body }) =>
  splitEvenly(supabase, params.billId, body.parts),
);
