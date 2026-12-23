import { route } from "@/lib/api/route";
import { MoveTableBody, SessionTableParams } from "@/modules/floor/schema";
import { moveTable, removeTable } from "@/modules/floor/server/floor-service";

/** PATCH /api/v1/table-sessions/:sessionId/tables/:tableId — the party moves from this table to a free one. */
export const PATCH = route({ params: SessionTableParams, body: MoveTableBody }, ({ supabase, params, body }) =>
  moveTable(supabase, params.sessionId, params.tableId, body.toTableId),
);

/** DELETE /api/v1/table-sessions/:sessionId/tables/:tableId — the party gives this table back. */
export const DELETE = route({ params: SessionTableParams }, ({ supabase, params }) =>
  removeTable(supabase, params.sessionId, params.tableId),
);
