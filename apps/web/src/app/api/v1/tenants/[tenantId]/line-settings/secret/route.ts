import { route } from "@/lib/api/route";
import { SecretBody, TenantParams } from "@/modules/line-reports/schema";
import { saveSecret } from "@/modules/line-reports/server/chat-service";

/** PUT /api/v1/tenants/:tenantId/line-settings/secret — set or remove the bot's channel secret (owner). Write-only. */
export const PUT = route({ params: TenantParams, body: SecretBody, maxBodyBytes: 1024 }, ({ supabase, params, body }) =>
  saveSecret(supabase, params.tenantId, body.secret));
