import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { getFloor } from "@/modules/floor/server/floor-service";

/** GET /api/v1/branches/:branchId/floor — tables, open sessions, buffet packages. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getFloor(supabase, params.branchId));
