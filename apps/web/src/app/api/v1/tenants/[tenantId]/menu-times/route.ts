import { route } from "@/lib/api/route";
import { MenuTimeBody, TenantParams } from "@/modules/menu/schema";
import { saveMenuTime } from "@/modules/menu/server/menu-times-service";

/** POST /api/v1/tenants/:tenantId/menu-times — sell categories or dishes only at certain times (menu.write). */
export const POST = route({ params: TenantParams, body: MenuTimeBody }, ({ supabase, params, body }) =>
  saveMenuTime(supabase, params.tenantId, null, body),
);
