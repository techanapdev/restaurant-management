import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/status/schema";
import { branchConnection } from "@/modules/status/server/status-service";

/** GET /api/v1/branches/:branchId/connection — the branch's screens, print bridges and slips waiting (branch.settings). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => branchConnection(supabase, params.branchId));
