import { route } from "@/lib/api/route";
import { NewKeyBody, TenantParams } from "@/modules/connections/schema";
import { createKey } from "@/modules/connections/server/connection-service";

/** POST /api/v1/tenants/:tenantId/api-keys — a new read-only key, shown this once (owner). */
export const POST = route({ params: TenantParams, body: NewKeyBody }, ({ supabase, params, body }) => createKey(supabase, params.tenantId, body));
