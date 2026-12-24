import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { DaysQuery } from "@/modules/reports/schema";
import { getMenuProfit } from "@/modules/reports/server/report-service";

/** GET /api/v1/branches/:branchId/menu-profit?from=&to= — sales and recipe cost per dish (report.read, stock add-on). */
export const GET = route({ params: BranchParams, query: DaysQuery }, ({ supabase, params, query }) => getMenuProfit(supabase, params.branchId, query));
