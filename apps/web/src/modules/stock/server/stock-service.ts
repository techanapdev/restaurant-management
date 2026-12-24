import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { IngredientBody, IngredientBook, RecipeBody, RecordStockBody, StockMove, StockOverview } from "../schema";

type Db = SupabaseClient<Database>;

/* The database checks the plan, who may, and every amount. */

export async function getIngredientBook(db: Db, tenantId: string): Promise<IngredientBook> {
  return unwrap(await db.rpc("ingredient_book", { p_tenant: tenantId })) as unknown as IngredientBook;
}

/** Add (no id) or change an ingredient. */
export async function saveIngredient(db: Db, tenantId: string, id: string | null, body: IngredientBody) {
  return {
    id: unwrap(await db.rpc("save_ingredient", {
      p_tenant: tenantId, p_id: id as string /* null adds */, p_name: body.name, p_unit: body.unit, p_active: body.active,
    })),
  };
}

export async function saveRecipe(db: Db, itemId: string, body: RecipeBody) {
  return { id: unwrap(await db.rpc("save_recipe", { p_item: itemId, p_lines: body.lines as unknown as Json })) };
}

export async function getStock(db: Db, branchId: string): Promise<StockOverview> {
  return unwrap(await db.rpc("stock_overview", { p_branch: branchId })) as unknown as StockOverview;
}

export async function getStockHistory(db: Db, branchId: string, ingredientId: string): Promise<StockMove[]> {
  return unwrap(await db.rpc("stock_history", { p_branch: branchId, p_ingredient: ingredientId })) as unknown as StockMove[];
}

export async function recordStock(db: Db, branchId: string, ingredientId: string, body: RecordStockBody) {
  const onHand = unwrap(await db.rpc("record_stock", {
    p_id: body.id, p_branch: branchId, p_ingredient: ingredientId, p_kind: body.kind, p_qty: body.qty,
    p_cost: body.cost ?? undefined, p_note: body.note ?? undefined,
  }));
  return { onHand: Number(onHand) };
}

export async function setStockAlert(db: Db, branchId: string, ingredientId: string, lowAt: number | null) {
  const { error } = await db.rpc("set_stock_alert", { p_branch: branchId, p_ingredient: ingredientId, p_low: lowAt as number /* null: never */ });
  if (error) throw error;
  return { lowAt };
}

export async function setStockSoldOut(db: Db, branchId: string, soldOut: boolean) {
  const { error } = await db.rpc("set_stock_sold_out", { p_branch: branchId, p_on: soldOut });
  if (error) throw error;
  return { soldOut };
}
