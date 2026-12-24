import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/preorder/schema";
import { listPreorders } from "@/modules/preorder/server/preorder-service";

/** GET /api/v1/branches/:branchId/preorders — orders ahead not handed over yet (order.write). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => listPreorders(supabase, params.branchId));
