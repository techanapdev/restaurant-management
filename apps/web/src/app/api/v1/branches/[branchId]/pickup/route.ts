import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/pickup/schema";
import { getPickupQueue } from "@/modules/pickup/server/pickup-service";

/** GET /api/v1/branches/:branchId/pickup — open queue numbers and the last few handed over (order.read). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getPickupQueue(supabase, params.branchId));
