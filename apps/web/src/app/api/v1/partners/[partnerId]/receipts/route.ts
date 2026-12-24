import { route } from "@/lib/api/route";
import { PartnerParams, ReceiptQuery } from "@/modules/partner-home/schema";
import { listReceipts } from "@/modules/partner-home/server/partner-home-service";

/** GET /api/v1/partners/:partnerId/receipts?shop=&page=&size= — what this partner received, newest first (its own team only). */
export const GET = route({ params: PartnerParams, query: ReceiptQuery }, ({ supabase, params, query }) => listReceipts(supabase, params.partnerId, query));
