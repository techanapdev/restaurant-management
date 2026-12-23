import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { HistoryQuery } from "@/modules/history/schema";
import { getHistoryPage } from "@/modules/history/server/history-service";

/** GET /api/v1/tenants/:tenantId/history — one page of who changed what, newest first. */
export const GET = route({ params: TenantParams, query: HistoryQuery }, ({ supabase, params, query }) =>
  getHistoryPage(supabase, params.tenantId, query));
