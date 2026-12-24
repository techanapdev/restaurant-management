import { route } from "@/lib/api/route";
import { DecideOrderBody, RequestParams } from "@/modules/table-qr/schema";
import { decideOrder } from "@/modules/table-qr/server/table-qr-service";

/** POST /api/v1/qr-orders/:requestId — accept a waiting QR order (it goes to the kitchen) or refuse it. */
export const POST = route({ params: RequestParams, body: DecideOrderBody }, ({ supabase, params, body }) => decideOrder(supabase, params.requestId, body));
