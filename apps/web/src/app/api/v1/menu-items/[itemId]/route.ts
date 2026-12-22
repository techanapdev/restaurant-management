import { route } from "@/lib/api/route";
import { MenuItemBody, MenuItemParams } from "@/modules/menu/schema";
import { updateMenuItem } from "@/modules/menu/server/menu-editor-service";

/** PUT /api/v1/menu-items/:itemId — save name, category, prices, station and availability. */
export const PUT = route({ params: MenuItemParams, body: MenuItemBody }, ({ supabase, params, body }) =>
  updateMenuItem(supabase, params.itemId, body),
);
