import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/line/schema";
import { checkLineSetup } from "@/modules/line/server/setup-service";

/** GET /api/v1/tenants/:tenantId/line-settings/check — what works in the shop's LINE and what is left, asking LINE (owner). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => checkLineSetup(supabase, params.tenantId));
