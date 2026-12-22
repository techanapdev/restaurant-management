import { route } from "@/lib/api/route";
import { reopenSession } from "@/modules/checkout/server/checkout-service";
import { SessionParams } from "@/modules/floor/schema";

/** POST /api/v1/table-sessions/:sessionId/reopen — back to ordering; unpaid bills are dropped. */
export const POST = route({ params: SessionParams }, ({ supabase, params }) => reopenSession(supabase, params.sessionId));
