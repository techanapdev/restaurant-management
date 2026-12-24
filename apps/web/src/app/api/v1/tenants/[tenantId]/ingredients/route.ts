import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { IngredientBody } from "@/modules/stock/schema";
import { saveIngredient } from "@/modules/stock/server/stock-service";

/** POST /api/v1/tenants/:tenantId/ingredients — add an ingredient to the brand (stock.write, brand-wide). */
export const POST = route({ params: TenantParams, body: IngredientBody }, ({ supabase, params, body }) =>
  saveIngredient(supabase, params.tenantId, null, body),
);
