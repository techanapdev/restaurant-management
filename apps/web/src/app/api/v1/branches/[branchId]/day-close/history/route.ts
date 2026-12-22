import { route } from "@/lib/api/route";
import { BranchParams, HistoryQuery } from "@/modules/day-close/schema";
import { getDayCloseHistory } from "@/modules/day-close/server/day-close-service";

/** GET /api/v1/branches/:branchId/day-close/history — past closes, newest first. */
export const GET = route({ params: BranchParams, query: HistoryQuery }, ({ supabase, params, query }) =>
  getDayCloseHistory(supabase, params.branchId, query.limit),
);
