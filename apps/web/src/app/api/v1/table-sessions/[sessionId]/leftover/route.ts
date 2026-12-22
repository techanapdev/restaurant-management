import { route } from "@/lib/api/route";
import { LeftoverBody } from "@/modules/checkout/schema";
import { setLeftover } from "@/modules/checkout/server/checkout-service";
import { SessionParams } from "@/modules/floor/schema";

/** PUT /api/v1/table-sessions/:sessionId/leftover — weighed leftovers in grams (0 clears); rebuilds the bill. */
export const PUT = route({ params: SessionParams, body: LeftoverBody }, ({ supabase, params, body }) =>
  setLeftover(supabase, params.sessionId, body.grams),
);
