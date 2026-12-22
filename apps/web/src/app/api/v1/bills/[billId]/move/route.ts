import { route } from "@/lib/api/route";
import { BillParams, MoveBody } from "@/modules/checkout/schema";
import { moveLines } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/move — move chosen lines (or part of them) to a new bill. */
export const POST = route({ params: BillParams, body: MoveBody }, ({ supabase, params, body }) =>
  moveLines(supabase, params.billId, body),
);
