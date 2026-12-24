import { route } from "@/lib/api/route";
import { MenuItemParams } from "@/modules/menu/schema";
import { RecipeBody } from "@/modules/stock/schema";
import { saveRecipe } from "@/modules/stock/server/stock-service";

/** PUT /api/v1/menu-items/:itemId/recipe — replace what one dish uses (no lines: no recipe). */
export const PUT = route({ params: MenuItemParams, body: RecipeBody }, ({ supabase, params, body }) =>
  saveRecipe(supabase, params.itemId, body),
);
