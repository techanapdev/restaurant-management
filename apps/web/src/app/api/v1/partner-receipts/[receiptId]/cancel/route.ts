import { route } from "@/lib/api/route";
import { CancelBody, ReceiptParams } from "@/modules/partner-home/schema";
import { cancelReceipt } from "@/modules/partner-home/server/partner-home-service";

/** POST /api/v1/partner-receipts/:receiptId/cancel — a shop's last receipt was a mistake: its round is due again (the partner's team). */
export const POST = route({ params: ReceiptParams, body: CancelBody }, ({ supabase, params, body }) => cancelReceipt(supabase, params.receiptId, body.reason));
