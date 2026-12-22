import { route } from "@/lib/api/route";
import { prepareBill } from "@/modules/checkout/server/checkout-service";
import { SessionParams } from "@/modules/floor/schema";

/** POST /api/v1/table-sessions/:sessionId/bills — bill everything not yet billed (stops QR ordering). */
export const POST = route({ params: SessionParams }, ({ supabase, params }) => prepareBill(supabase, params.sessionId));
