import { route } from "@/lib/api/route";
import { BranchParams, CountBody } from "@/modules/day-close/schema";
import { closeDrawer } from "@/modules/day-close/server/day-close-service";

/** POST /api/v1/branches/:branchId/cash-drawer/close — count and close the drawer at a shift change (dayclose.perform). */
export const POST = route({ params: BranchParams, body: CountBody }, ({ supabase, params, body }) =>
  closeDrawer(supabase, params.branchId, body),
);
