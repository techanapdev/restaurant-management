import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/printing/schema";
import { getPrintAlerts } from "@/modules/printing/server/printing-service";

/** GET /api/v1/branches/:branchId/print-alerts — slips that failed, are stuck or moved to a backup printer. */
export const GET = route({ params: BranchParams }, ({ supabase, params }) =>
  getPrintAlerts(supabase, params.branchId),
);
