import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { DeliveryReportQuery, StatementBody } from "@/modules/delivery-apps/schema";
import { getPayouts, importStatement } from "@/modules/delivery-apps/server/payout-service";

/** GET /api/v1/branches/:branchId/delivery-statements?from=&to= — report lines and keyed orders to compare (report.read). */
export const GET = route({ params: BranchParams, query: DeliveryReportQuery }, ({ supabase, params, query }) => getPayouts(supabase, params.branchId, query));

/** POST /api/v1/branches/:branchId/delivery-statements — the lines of one report file (dayclose.perform). */
export const POST = route({ params: BranchParams, body: StatementBody, maxBodyBytes: 1024 * 1024 }, ({ supabase, params, body }) =>
  importStatement(supabase, params.branchId, body),
);
