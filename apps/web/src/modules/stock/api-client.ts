import { api } from "@/lib/api/client";
import type { IngredientBody, RecipeBody, RecordStockBody, StockMove } from "./schema";

export const createIngredient = (tenantId: string, body: IngredientBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/ingredients`, { method: "POST", body });
export const updateIngredient = (tenantId: string, id: string, body: IngredientBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/ingredients/${id}`, { method: "PUT", body });
export const saveRecipe = (itemId: string, body: RecipeBody) =>
  api<{ id: string }>(`/menu-items/${itemId}/recipe`, { method: "PUT", body });

export const recordStock = (branchId: string, ingredientId: string, body: RecordStockBody) =>
  api<{ onHand: number }>(`/branches/${branchId}/stock/${ingredientId}/moves`, { method: "POST", body });
export const getHistory = (branchId: string, ingredientId: string) =>
  api<StockMove[]>(`/branches/${branchId}/stock/${ingredientId}/moves`);
export const setAlert = (branchId: string, ingredientId: string, lowAt: number | null) =>
  api<{ lowAt: number | null }>(`/branches/${branchId}/stock/${ingredientId}/alert`, { method: "PUT", body: { lowAt } });
export const setSoldOut = (branchId: string, soldOut: boolean) =>
  api<{ soldOut: boolean }>(`/branches/${branchId}/stock/settings`, { method: "PUT", body: { soldOut } });
