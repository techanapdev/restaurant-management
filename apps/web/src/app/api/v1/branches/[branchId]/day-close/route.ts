import { route } from "@/lib/api/route";
import { BranchParams, CloseDayBody } from "@/modules/day-close/schema";
import { closeDay, getDayCloseStatus } from "@/modules/day-close/server/day-close-service";

/** GET /api/v1/branches/:branchId/day-close — open drawer and today's running totals (dayclose.perform or report.read). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getDayCloseStatus(supabase, params.branchId));

/** POST /api/v1/branches/:branchId/day-close — close today: counts and closes the open drawer (dayclose.perform). */
export const POST = route({ params: BranchParams, body: CloseDayBody }, ({ supabase, params, body }) =>
  closeDay(supabase, params.branchId, body),
);
