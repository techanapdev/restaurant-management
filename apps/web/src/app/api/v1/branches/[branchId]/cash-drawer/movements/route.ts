import { route } from "@/lib/api/route";
import { BranchParams, MovementBody } from "@/modules/day-close/schema";
import { recordMovement } from "@/modules/day-close/server/day-close-service";

/** POST /api/v1/branches/:branchId/cash-drawer/movements — pay-in / pay-out on the open drawer (idempotent by id). */
export const POST = route({ params: BranchParams, body: MovementBody }, ({ supabase, params, body }) =>
  recordMovement(supabase, params.branchId, body),
);
