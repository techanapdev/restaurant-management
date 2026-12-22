import { z } from "zod";
import { Id } from "@/lib/schemas";

/** branches.settings.billing, with safe defaults when unset. */
export const BillingSettings = z
  .object({
    vatMode: z.enum(["none", "inclusive", "exclusive"]).default("inclusive"),
    vatRate: z.number().min(0).max(0.3).default(0.07),
    serviceChargeRate: z.number().min(0).max(0.3).default(0),
  })
  .default({ vatMode: "inclusive", vatRate: 0.07, serviceChargeRate: 0 });

export interface PosStation {
  key: string;
  name: string;
  output: "screen" | "printer" | "both";
}

export interface PosConfig {
  tenantId: string;
  branchId: string;
  branchName: string;
  billing: z.infer<typeof BillingSettings>;
  stations: PosStation[];
}

export interface PosMenu {
  categories: Array<{ id: string; name: string }>;
  /** Prices are baht (numeric) as stored; convert to satang at the edge. */
  items: Array<{
    menuItemId: string;
    categoryId: string | null;
    name: string;
    price: number;
    stationKey: string | null;
    imageUrl: string | null;
  }>;
}

/** POS page query: an optional table party from the floor plan. */
export const PosSearch = z.object({
  session: Id.optional(),
  table: z.string().max(40).optional(),
});

export interface PosTable {
  sessionId: string;
  label: string;
}
