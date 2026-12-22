import { route } from "@/lib/api/route";
import { ConfirmBody, PaymentParams } from "@/modules/checkout/schema";
import { confirmPayment } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/payments/:paymentId/confirm — the money arrived (accept) or didn't (reject). */
export const POST = route({ params: PaymentParams, body: ConfirmBody }, ({ supabase, params, body }) =>
  confirmPayment(supabase, params.paymentId, body.accept),
);
