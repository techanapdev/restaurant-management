import { route } from "@/lib/api/route";
import { getCheckout } from "@/modules/checkout/server/checkout-service";
import { SessionParams } from "@/modules/floor/schema";

/** GET /api/v1/table-sessions/:sessionId/checkout — the party's bills, lines and payments. */
export const GET = route({ params: SessionParams }, ({ supabase, params }) => getCheckout(supabase, params.sessionId));
