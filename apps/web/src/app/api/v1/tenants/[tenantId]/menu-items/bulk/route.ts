import { route } from "@/lib/api/route";
import { BulkEditBody, TenantParams } from "@/modules/menu/schema";
import { bulkEditMenu } from "@/modules/menu/server/menu-editor-service";

/** POST /api/v1/tenants/:tenantId/menu-items/bulk — change many dishes at once, all or none (menu.write). */
export const POST = route({ params: TenantParams, body: BulkEditBody }, ({ supabase, params, body }) =>
  bulkEditMenu(supabase, params.tenantId, body),
);
