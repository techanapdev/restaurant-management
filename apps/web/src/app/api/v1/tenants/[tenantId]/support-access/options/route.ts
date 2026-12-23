import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/access/schema";
import { supportAccessOptions } from "@/modules/access/server/support-service";

/** GET /api/v1/tenants/:tenantId/support-access/options — whom the owner can let in, and who is asking (owner only). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => supportAccessOptions(supabase, params.tenantId));
