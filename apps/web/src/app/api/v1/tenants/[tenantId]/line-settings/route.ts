import { route } from "@/lib/api/route";
import { LineSettingsBody, TenantParams } from "@/modules/line/schema";
import { saveLineSettings } from "@/modules/line/server/settings-service";

/** PUT /api/v1/tenants/:tenantId/line-settings — LINE Login channel and LIFF app (owner). */
export const PUT = route({ params: TenantParams, body: LineSettingsBody }, ({ supabase, params, body }) =>
  saveLineSettings(supabase, params.tenantId, body));
