import { z } from "zod";
import { Id } from "@/lib/schemas";

export const IngredientParams = z.object({ tenantId: Id, ingredientId: Id });
export const BranchIngredientParams = z.object({ branchId: Id, ingredientId: Id });
const Qty = z.number().min(0).max(10_000_000);

export const IngredientBody = z.object({
  name: z.string().trim().min(1, "ใส่ชื่อวัตถุดิบ").max(80),
  unit: z.string().trim().min(1, "ใส่หน่วย").max(20),
  active: z.boolean().default(true),
});
export type IngredientBody = z.input<typeof IngredientBody>;

export const RecipeBody = z.object({
  lines: z.array(z.object({ ingredientId: Id, qty: z.number().min(0.001).max(100_000) })).max(40),
});
export type RecipeBody = z.infer<typeof RecipeBody>;

export const RecordStockBody = z.object({
  /** Made on the device: sent twice, it counts once. */
  id: Id,
  kind: z.enum(["receive", "waste", "count"]),
  qty: Qty,
  /** Paid for the whole delivery, in baht. */
  cost: z.number().min(0).max(10_000_000).nullish(),
  note: z.string().trim().max(200).nullish(),
});
export type RecordStockBody = z.infer<typeof RecordStockBody>;
export type RecordKind = RecordStockBody["kind"];

export const StockAlertBody = z.object({ lowAt: Qty.nullable() });
export const StockSettingsBody = z.object({ soldOut: z.boolean() });

export interface Ingredient {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  /** Baht for one unit, from the last delivery with a price. */
  unitCost: number | null;
  dishes: number;
}

export interface Dish {
  id: string;
  name: string;
  category: string | null;
  price: number;
  recipe: RecipeBody["lines"];
}

export interface IngredientBook {
  ingredients: Ingredient[];
  dishes: Dish[];
}

export interface StockItem {
  id: string;
  name: string;
  unit: string;
  /** Null until the branch counts or receives it once. */
  onHand: number | null;
  lowAt: number | null;
  unitCost: number | null;
  used7: number;
}

export interface StockOverview {
  canEdit: boolean;
  /** Dishes go off sale by themselves when an ingredient runs out. */
  soldOut: boolean;
  items: StockItem[];
}

export interface StockMove {
  id: string;
  kind: RecordKind | "sale" | "sale_cancel";
  change: number;
  onHand: number;
  cost: number | null;
  note: string | null;
  dish: string | null;
  by: string | null;
  at: string;
}
