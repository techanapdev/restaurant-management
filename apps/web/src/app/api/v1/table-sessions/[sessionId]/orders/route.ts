import { route } from "@/lib/api/route";
import { SessionParams } from "@/modules/floor/schema";
import { listSessionOrders } from "@/modules/floor/server/floor-service";

/** GET /api/v1/table-sessions/:sessionId/orders — the party's orders, to choose from when splitting. */
export const GET = route({ params: SessionParams }, ({ supabase, params }) => listSessionOrders(supabase, params.sessionId));
