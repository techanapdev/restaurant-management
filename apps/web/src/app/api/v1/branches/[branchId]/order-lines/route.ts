import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { OrderLinesQuery } from "@/modules/reports/schema";
import { getOrderLines } from "@/modules/reports/server/report-service";

/** GET /api/v1/branches/:branchId/order-lines?from=&to=[&at=&id=] — every dish ordered, 4,000 at a time (report.read). */
export const GET = route({ params: BranchParams, query: OrderLinesQuery }, ({ supabase, params, query }) => getOrderLines(supabase, params.branchId, query));
