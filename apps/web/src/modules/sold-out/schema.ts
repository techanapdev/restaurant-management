import { z } from "zod";
import type { StockState } from "@rm/restaurant";
import { Id } from "@/lib/schemas";

export const SoldOutParams = z.object({ branchId: Id, menuItemId: Id });

export const SoldOutBody = z.object({ state: z.enum(["available", "today", "until_back"]) });

export interface StockItem {
  menuItemId: string;
  categoryId: string | null;
  name: string;
  state: StockState;
}
