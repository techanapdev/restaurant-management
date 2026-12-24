import { after } from "next/server";
import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { sendWebhooks } from "@/lib/webhooks/send";
import { OfflinePaymentBody } from "@/modules/offline-cash/schema";
import { listOfflinePayments, syncOfflinePayment } from "@/modules/offline-cash/server/offline-cash-service";

/** GET /api/v1/branches/:branchId/offline-payments — offline cash waiting for a manager, and the last week's. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => listOfflinePayments(supabase, params.branchId));

/** POST /api/v1/branches/:branchId/offline-payments — send one payment taken offline (idempotent by id). */
export const POST = route({ params: BranchParams, body: OfflinePaymentBody }, ({ supabase, params, body }) => {
  after(sendWebhooks);
  return syncOfflinePayment(supabase, params.branchId, body);
});
