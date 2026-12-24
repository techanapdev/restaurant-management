import { route } from "@/lib/api/route";
import { BranchParams, ScreenBody } from "@/modules/status/schema";
import { touchScreen } from "@/modules/status/server/status-service";

/** POST /api/v1/branches/:branchId/screens — a work screen says it is open and connected (order.read or kitchen.read). */
export const POST = route({ params: BranchParams, body: ScreenBody }, ({ supabase, params, body }) => touchScreen(supabase, params.branchId, body));
