import { route } from "@/lib/api/route";
import { MenuCategoryBody, TenantParams } from "@/modules/menu/schema";
import { createMenuCategory } from "@/modules/menu/server/menu-editor-service";

/** POST /api/v1/tenants/:tenantId/menu-categories — add a category (menu.write). */
export const POST = route({ params: TenantParams, body: MenuCategoryBody }, ({ supabase, params, body }) =>
  createMenuCategory(supabase, params.tenantId, body.name),
);
