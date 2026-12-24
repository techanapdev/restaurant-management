import type { DishSales, OrderLine } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";

export const DaysQuery = z.object({ from: z.iso.date(), to: z.iso.date() });
export type DaysQuery = z.infer<typeof DaysQuery>;
/** `at` and `id` are the last page's `next`. */
export const OrderLinesQuery = DaysQuery.extend({ at: z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), "เวลาไม่ถูกต้อง").optional(), id: Id.optional() });
export type OrderLinesQuery = z.infer<typeof OrderLinesQuery>;
export interface OrderLinesPage {
  rows: OrderLine[];
  next: { at: string; id: string } | null;
}
export type { DishSales, OrderLine };
