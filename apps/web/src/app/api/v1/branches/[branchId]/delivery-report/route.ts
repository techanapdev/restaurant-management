import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { DeliveryReportQuery } from "@/modules/delivery-apps/schema";
import { getDeliveryReport } from "@/modules/delivery-apps/server/delivery-service";

/** GET /api/v1/branches/:branchId/delivery-report?from=&to= — paid orders per app (report.read). */
export const GET = route({ params: BranchParams, query: DeliveryReportQuery }, ({ supabase, params, query }) =>
  getDeliveryReport(supabase, params.branchId, query),
);
