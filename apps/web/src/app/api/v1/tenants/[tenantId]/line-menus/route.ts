import { route } from "@/lib/api/route";
import { MenuBody, TenantParams } from "@/modules/tiers/schema";
import { saveMenu } from "@/modules/tiers/server/line-menu-service";

/** PUT /api/v1/tenants/:tenantId/line-menus — make or replace a level's LINE menu, or everyone's (promo.manage). */
export const PUT = route({ params: TenantParams, body: MenuBody }, ({ supabase, params, body }) => saveMenu(supabase, params.tenantId, body));
