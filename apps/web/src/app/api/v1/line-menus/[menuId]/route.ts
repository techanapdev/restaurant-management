import { route } from "@/lib/api/route";
import { MenuParams } from "@/modules/tiers/schema";
import { deleteMenu } from "@/modules/tiers/server/line-menu-service";

/** DELETE /api/v1/line-menus/:menuId — take a menu out of LINE (promo.manage). */
export const DELETE = route({ params: MenuParams }, ({ supabase, params }) => deleteMenu(supabase, params.menuId));
