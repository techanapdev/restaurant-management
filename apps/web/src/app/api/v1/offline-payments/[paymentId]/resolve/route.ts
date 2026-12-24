import { after } from "next/server";
import { route } from "@/lib/api/route";
import { sendWebhooks } from "@/lib/webhooks/send";
import { OfflinePaymentParams, ResolveBody } from "@/modules/offline-cash/schema";
import { resolveOfflinePayment } from "@/modules/offline-cash/server/offline-cash-service";

/** POST /api/v1/offline-payments/:paymentId/resolve — a manager accepts it as a sale or marks it handled. */
export const POST = route({ params: OfflinePaymentParams, body: ResolveBody }, ({ supabase, params, body }) => {
  after(sendWebhooks);
  return resolveOfflinePayment(supabase, params.paymentId, body);
});
