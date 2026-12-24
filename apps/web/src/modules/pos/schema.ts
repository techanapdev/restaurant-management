import type { ModifierGroupDto } from "@/lib/menu/modifiers";
import type { DeliveryApp, SaleTime } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";
import { DEFAULT_BILLING, DEFAULT_PAY_TIMING } from "./settings";

/** branches.settings.billing, with safe defaults when unset. */
export const BillingSettings = z
  .object({
    vatMode: z.enum(["none", "inclusive", "exclusive"]).default(DEFAULT_BILLING.vatMode),
    vatRate: z.number().min(0).max(0.3).default(DEFAULT_BILLING.vatRate),
    serviceChargeRate: z.number().min(0).max(0.3).default(DEFAULT_BILLING.serviceChargeRate),
  })
  .default(DEFAULT_BILLING);

/** Who pays first, per channel, for orders taken at the counter (no table). */
export const PayTimingSettings = z
  .object({
    dine_in: z.enum(["before", "after"]).default(DEFAULT_PAY_TIMING.dine_in),
    takeaway: z.enum(["before", "after"]).default(DEFAULT_PAY_TIMING.takeaway),
  })
  .default(DEFAULT_PAY_TIMING);
export type PayTimingSettings = z.infer<typeof PayTimingSettings>;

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
  payTiming: PayTimingSettings;
  stations: PosStation[];
  /** The shop's print bridge prints kitchen tickets for printer stations: the POS must not print them too. */
  ticketsByBridge: boolean;
  /** Delivery apps whose orders this branch keys in. Absent in configs cached before they existed. */
  deliveryApps?: DeliveryApp[];
  /** Counter orders get a queue number to call. Absent in configs cached before it existed. */
  pickup?: boolean;
  /** Absent in configs cached before dishes had times. */
  timezone?: string;
}

export interface PosMenuItem {
  menuItemId: string;
  categoryId: string | null;
  name: string;
  /** Dine-in price. */
  price: number;
  /** Resolved for the branch (same as dine-in when the shop set none). Absent in menus cached before they existed. */
  takeawayPrice?: number | null;
  deliveryPrice?: number | null;
  stationKey: string | null;
  imageUrl: string | null;
  /** Groups to choose from before adding (empty: add straight away). */
  modifierGroupIds: string[];
  /** Place on the menu. Absent in menus cached before it existed. */
  sort?: number;
  /** When it is sold; null or absent: always. */
  saleTimes?: SaleTime[] | null;
}

export interface PosMenu {
  categories: Array<{ id: string; name: string }>;
  /** The brand's active modifier groups (prices in baht). */
  modifierGroups: ModifierGroupDto[];
  /** Prices are baht (numeric) as stored; convert to satang at the edge. */
  items: PosMenuItem[];
  /** Sold out at this branch, today only or until brought back. Absent in menus cached before it existed. */
  soldOutItems?: Array<PosMenuItem & { today: boolean }>;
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
