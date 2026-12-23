import { route } from "@/lib/api/route";
import { GrantSupportBody, TenantParams } from "@/modules/access/schema";
import { grantSupportAccess, listSupportAccess } from "@/modules/access/server/support-service";

/** GET /api/v1/tenants/:tenantId/support-access — who the owner has let in (owner only). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => listSupportAccess(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/support-access — let someone on the setup team in (owner only). */
export const POST = route({ params: TenantParams, body: GrantSupportBody }, ({ supabase, params, body }) =>
  grantSupportAccess(supabase, params.tenantId, body));
