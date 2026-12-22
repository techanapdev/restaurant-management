import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/printing/schema";
import { getBranchPrinting } from "@/modules/printing/server/printing-service";

/** GET /api/v1/branches/:branchId/printing — printers, bridges and recent jobs (branch.settings). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchPrinting(supabase, params.branchId));
