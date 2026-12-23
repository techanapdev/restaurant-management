import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { getSnapshot } from "@/modules/offline-cash/server/offline-cash-service";

/** GET /api/v1/branches/:branchId/offline-snapshot — what a till keeps to take cash without internet. */
export const GET = route({ params: BranchParams }, ({ supabase, params, user }) => getSnapshot(supabase, params.branchId, user.id));
