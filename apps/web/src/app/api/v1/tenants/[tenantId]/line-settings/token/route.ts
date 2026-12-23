import { route } from "@/lib/api/route";
import { LineTokenBody, TenantParams } from "@/modules/line/schema";
import { saveLineToken } from "@/modules/line/server/settings-service";

/** PUT /api/v1/tenants/:tenantId/line-settings/token — set or remove the Messaging API token (owner). Write-only. */
export const PUT = route({ params: TenantParams, body: LineTokenBody, maxBodyBytes: 2048 }, ({ supabase, params, body }) =>
  saveLineToken(supabase, params.tenantId, body.token));
