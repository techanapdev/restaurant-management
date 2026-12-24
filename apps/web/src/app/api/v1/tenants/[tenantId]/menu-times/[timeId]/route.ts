import { route } from "@/lib/api/route";
import { MenuTimeBody, MenuTimeParams } from "@/modules/menu/schema";
import { deleteMenuTime, saveMenuTime } from "@/modules/menu/server/menu-times-service";

/** PUT /api/v1/tenants/:tenantId/menu-times/:timeId — change its hours and what it covers. */
export const PUT = route({ params: MenuTimeParams, body: MenuTimeBody }, ({ supabase, params, body }) =>
  saveMenuTime(supabase, params.tenantId, params.timeId, body),
);

/** DELETE /api/v1/tenants/:tenantId/menu-times/:timeId — its dishes are sold all day again. */
export const DELETE = route({ params: MenuTimeParams }, ({ supabase, params }) => deleteMenuTime(supabase, params.tenantId, params.timeId));
