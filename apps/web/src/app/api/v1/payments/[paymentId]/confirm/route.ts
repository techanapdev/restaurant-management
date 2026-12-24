import { after } from "next/server";
import { route } from "@/lib/api/route";
import { menuAfterBill } from "@/lib/line/menus";
import { sendWebhooks } from "@/lib/webhooks/send";
import { ConfirmBody, PaymentParams } from "@/modules/checkout/schema";
import { confirmPayment } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/payments/:paymentId/confirm — the money arrived (accept) or didn't (reject). */
export const POST = route({ params: PaymentParams, body: ConfirmBody }, ({ supabase, params, body }) => {
  after(() => menuAfterBill({ paymentId: params.paymentId })); // the member may be at another level now
  after(sendWebhooks);
  return confirmPayment(supabase, params.paymentId, body.accept);
});
