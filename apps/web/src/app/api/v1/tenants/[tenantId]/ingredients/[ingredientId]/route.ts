import { route } from "@/lib/api/route";
import { IngredientBody, IngredientParams } from "@/modules/stock/schema";
import { saveIngredient } from "@/modules/stock/server/stock-service";

/** PUT /api/v1/tenants/:tenantId/ingredients/:ingredientId — rename it, or stop using it. */
export const PUT = route({ params: IngredientParams, body: IngredientBody }, ({ supabase, params, body }) =>
  saveIngredient(supabase, params.tenantId, params.ingredientId, body),
);
