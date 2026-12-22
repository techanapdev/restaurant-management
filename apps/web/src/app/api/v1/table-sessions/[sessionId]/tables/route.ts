import { route } from "@/lib/api/route";
import { AddTableBody, SessionParams } from "@/modules/floor/schema";
import { addTable } from "@/modules/floor/server/floor-service";

/** POST /api/v1/table-sessions/:sessionId/tables — add a free table to the party. */
export const POST = route({ params: SessionParams, body: AddTableBody }, ({ supabase, params, body }) =>
  addTable(supabase, params.sessionId, body.tableId),
);
