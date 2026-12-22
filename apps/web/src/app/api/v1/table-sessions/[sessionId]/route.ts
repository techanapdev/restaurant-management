import { route } from "@/lib/api/route";
import { SessionParams, UpdateGuestsBody } from "@/modules/floor/schema";
import { updateGuests } from "@/modules/floor/server/floor-service";

/** PATCH /api/v1/table-sessions/:sessionId — change guest counts. */
export const PATCH = route({ params: SessionParams, body: UpdateGuestsBody }, ({ supabase, params, body }) =>
  updateGuests(supabase, params.sessionId, body),
);
