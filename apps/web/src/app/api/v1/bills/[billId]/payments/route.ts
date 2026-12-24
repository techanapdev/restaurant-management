import { after } from "next/server";
import { route } from "@/lib/api/route";
import { menuAfterBill } from "@/lib/line/menus";
import { sendWebhooks } from "@/lib/webhooks/send";
import { BillParams, PaymentBody } from "@/modules/checkout/schema";
import { recordPayment } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/payments — record a payment (idempotent by id). */
export const POST = route({ params: BillParams, body: PaymentBody }, ({ supabase, params, body }) => {
  after(() => menuAfterBill({ billId: params.billId })); // the member may be at another level now
  after(sendWebhooks);
  return recordPayment(supabase, params.billId, body);
});
