import { route } from "@/lib/api/route";
import { BillParams, PaymentBody } from "@/modules/checkout/schema";
import { recordPayment } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/payments — record a payment (idempotent by id). */
export const POST = route({ params: BillParams, body: PaymentBody }, ({ supabase, params, body }) =>
  recordPayment(supabase, params.billId, body),
);
