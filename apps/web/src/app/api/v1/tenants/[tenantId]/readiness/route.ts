import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/shop/schema";
import { getReadiness } from "@/modules/shop/server/shop-service";

/** GET /api/v1/tenants/:tenantId/readiness — what is left before the shop can open. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getReadiness(supabase, params.tenantId));
