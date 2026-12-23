import { route } from "@/lib/api/route";
import { SessionParams, SplitBody } from "@/modules/floor/schema";
import { splitSession } from "@/modules/floor/server/floor-service";

/** POST /api/v1/table-sessions/:sessionId/split — some tables, guests and orders become a new party. */
export const POST = route({ params: SessionParams, body: SplitBody }, ({ supabase, params, body }) =>
  splitSession(supabase, params.sessionId, body),
);
