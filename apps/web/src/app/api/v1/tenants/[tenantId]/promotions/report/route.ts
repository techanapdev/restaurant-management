import { route } from "@/lib/api/route";
import { ReportQuery, TenantParams } from "@/modules/promotions/schema";
import { promotionReport } from "@/modules/promotions/server/promotions-service";

/** GET /api/v1/tenants/:tenantId/promotions/report?from&to — uses and referrals (report.read or promo.manage). */
export const GET = route({ params: TenantParams, query: ReportQuery }, ({ supabase, params, query }) =>
  promotionReport(supabase, params.tenantId, query.from, query.to),
);
