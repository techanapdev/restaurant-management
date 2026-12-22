import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const PackageParams = z.object({ packageId: Id });
export const BranchPackageParams = z.object({ branchId: Id, packageId: Id });

/** Baht; null means "not set" (follow the next price in line). */
const Price = z.number().min(0).max(100000).multipleOf(0.01);
const OptionalPrice = Price.nullable();

export const BuffetPricesBody = z.object({
  priceAdult: OptionalPrice,
  priceChild: OptionalPrice,
  weekendPriceAdult: OptionalPrice,
  weekendPriceChild: OptionalPrice,
});
export type BuffetPricesBody = z.infer<typeof BuffetPricesBody>;

export const BuffetPackageBody = z.object({
  name: z.string().trim().min(1).max(60),
  active: z.boolean(),
  durationMinutes: z.number().int().min(0).max(600).nullable(),
  priceAdult: Price,
  priceChild: OptionalPrice,
  weekendPriceAdult: OptionalPrice,
  weekendPriceChild: OptionalPrice,
  rules: z.object({
    /** Customers (QR) may order this many buffet dishes per round. */
    maxItemsPerRound: z.number().int().min(0).max(200).nullable(),
    roundMinutes: z.number().int().min(0).max(240).nullable(),
    overtimeFeePer15Min: OptionalPrice,
    graceMinutes: z.number().int().min(0).max(120).nullable(),
    leftoverFeePer100g: OptionalPrice,
  }),
  /** Menu items included in the price. */
  itemIds: z.array(Id).max(500),
});
export type BuffetPackageBody = z.infer<typeof BuffetPackageBody>;

export interface BuffetPackage extends BuffetPackageBody {
  id: string;
  /** Branch overrides by branch id. */
  branchPrices: Record<string, BuffetPricesBody>;
}

export interface BuffetAdmin {
  packages: BuffetPackage[];
  branches: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string; category: string | null }>;
}
