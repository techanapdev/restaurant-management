import { route } from "@/lib/api/route";
import { BranchParams, OpenDrawerBody } from "@/modules/day-close/schema";
import { openDrawer } from "@/modules/day-close/server/day-close-service";

/** POST /api/v1/branches/:branchId/cash-drawer — open the drawer with a float (dayclose.perform). */
export const POST = route({ params: BranchParams, body: OpenDrawerBody }, ({ supabase, params, body }) =>
  openDrawer(supabase, params.branchId, body.openingFloat),
);
