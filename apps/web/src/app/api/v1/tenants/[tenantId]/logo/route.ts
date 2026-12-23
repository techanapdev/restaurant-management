import { route } from "@/lib/api/route";
import { LogoBody, TenantParams } from "@/modules/line/schema";
import { saveLogo } from "@/modules/line/server/settings-service";

/** PUT /api/v1/tenants/:tenantId/logo — attach an uploaded shop logo, or remove it (owner). */
export const PUT = route({ params: TenantParams, body: LogoBody }, ({ supabase, params, body }) => saveLogo(supabase, params.tenantId, body.path));
