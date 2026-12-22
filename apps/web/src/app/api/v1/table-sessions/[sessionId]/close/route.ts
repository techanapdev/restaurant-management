import { route } from "@/lib/api/route";
import { SessionParams } from "@/modules/floor/schema";
import { closeSession } from "@/modules/floor/server/floor-service";

/** POST /api/v1/table-sessions/:sessionId/close — free the tables (no open bills allowed). */
export const POST = route({ params: SessionParams }, ({ supabase, params }) => closeSession(supabase, params.sessionId));
