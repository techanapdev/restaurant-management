import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/pos-access/schema";
import { getBranchPosAccess } from "@/modules/pos-access/server/pos-access-service";

/** GET /api/v1/branches/:branchId/pos-access — PIN staff and registered devices. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchPosAccess(supabase, params.branchId));
