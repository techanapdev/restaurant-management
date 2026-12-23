import { route } from "@/lib/api/route";
import { AskSupportBody, TenantParams } from "@/modules/access/schema";
import { askSupportAccess } from "@/modules/access/server/support-service";

/** POST /api/v1/tenants/:tenantId/support-requests — the setup team asks the owner for access. */
export const POST = route({ params: TenantParams, body: AskSupportBody }, ({ supabase, params, body }) =>
  askSupportAccess(supabase, params.tenantId, body));
