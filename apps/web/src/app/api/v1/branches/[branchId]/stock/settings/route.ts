import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { StockSettingsBody } from "@/modules/stock/schema";
import { setStockSoldOut } from "@/modules/stock/server/stock-service";

/** PUT /api/v1/branches/:branchId/stock/settings — whether dishes go off sale when an ingredient runs out. */
export const PUT = route({ params: BranchParams, body: StockSettingsBody }, ({ supabase, params, body }) =>
  setStockSoldOut(supabase, params.branchId, body.soldOut),
);
