import { route } from "@/lib/api/route";
import { MergeBody, SessionParams } from "@/modules/floor/schema";
import { mergeSessions } from "@/modules/floor/server/floor-service";

/** POST /api/v1/table-sessions/:sessionId/merge — move another party's tables and orders into this one. */
export const POST = route({ params: SessionParams, body: MergeBody }, ({ supabase, params, body }) =>
  mergeSessions(supabase, params.sessionId, body.sourceSessionId),
);
