import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { getPosConfig } from "@/modules/pos/server/pos-service";

/** GET /api/v1/branches/:branchId/pos-config — branch, billing policy, kitchen stations. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getPosConfig(supabase, params.branchId));
