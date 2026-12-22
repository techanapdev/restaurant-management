import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/staff-transfers/schema";
import { getTransferOptions } from "@/modules/staff-transfers/server/staff-transfers-service";

/** GET /api/v1/tenants/:tenantId/staff-transfers/options — branches and staff I can send elsewhere. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getTransferOptions(supabase, params.tenantId));
