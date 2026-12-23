import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { getBranchMenu } from "@/modules/pos/server/pos-service";

/** GET /api/v1/branches/:branchId/menu — available items with branch prices, and the sold-out ones apart. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchMenu(supabase, params.branchId));
