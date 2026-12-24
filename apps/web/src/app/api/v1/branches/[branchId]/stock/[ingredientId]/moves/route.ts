import { route } from "@/lib/api/route";
import { BranchIngredientParams, RecordStockBody } from "@/modules/stock/schema";
import { getStockHistory, recordStock } from "@/modules/stock/server/stock-service";

/** GET /api/v1/branches/:branchId/stock/:ingredientId/moves — its latest 100 moves (stock.read). */
export const GET = route({ params: BranchIngredientParams }, ({ supabase, params }) =>
  getStockHistory(supabase, params.branchId, params.ingredientId),
);

/** POST /api/v1/branches/:branchId/stock/:ingredientId/moves — a delivery, waste or a count (stock.write). Safe to resend. */
export const POST = route({ params: BranchIngredientParams, body: RecordStockBody }, ({ supabase, params, body }) =>
  recordStock(supabase, params.branchId, params.ingredientId, body),
);
