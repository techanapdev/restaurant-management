import { route } from "@/lib/api/route";
import { BranchIngredientParams, StockAlertBody } from "@/modules/stock/schema";
import { setStockAlert } from "@/modules/stock/server/stock-service";

/** PUT /api/v1/branches/:branchId/stock/:ingredientId/alert — warn at this amount (null: never). */
export const PUT = route({ params: BranchIngredientParams, body: StockAlertBody }, ({ supabase, params, body }) =>
  setStockAlert(supabase, params.branchId, params.ingredientId, body.lowAt),
);
