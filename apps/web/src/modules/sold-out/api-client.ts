import type { StockState } from "@rm/restaurant";
import { api } from "@/lib/api/client";

export const setSoldOut = (branchId: string, menuItemId: string, state: StockState) =>
  api<{ state: StockState }>(`/branches/${branchId}/sold-out/${menuItemId}`, { method: "PUT", body: { state } });
