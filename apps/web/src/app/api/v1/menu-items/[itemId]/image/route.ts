import { route } from "@/lib/api/route";
import { MenuImageBody, MenuItemParams } from "@/modules/menu/schema";
import { setMenuImage } from "@/modules/menu/server/menu-service";

/** PUT /api/v1/menu-items/:itemId/image — attach an uploaded photo (replaces and deletes the old one). */
export const PUT = route({ params: MenuItemParams, body: MenuImageBody }, ({ supabase, params, body }) =>
  setMenuImage(supabase, params.itemId, body.path),
);

/** DELETE /api/v1/menu-items/:itemId/image — remove the photo. */
export const DELETE = route({ params: MenuItemParams }, ({ supabase, params }) => setMenuImage(supabase, params.itemId, null));
