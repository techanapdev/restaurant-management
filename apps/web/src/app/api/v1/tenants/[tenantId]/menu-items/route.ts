import { route } from "@/lib/api/route";
import { MenuItemBody, TenantParams } from "@/modules/menu/schema";
import { createMenuItem, getMenuEditor } from "@/modules/menu/server/menu-editor-service";

/** GET /api/v1/tenants/:tenantId/menu-items — the brand menu with prices per channel. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getMenuEditor(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/menu-items — add a menu item (menu.write). */
export const POST = route({ params: TenantParams, body: MenuItemBody }, ({ supabase, params, body }) =>
  createMenuItem(supabase, params.tenantId, body),
);
