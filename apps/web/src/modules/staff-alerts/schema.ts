import { z } from "zod";
import { Id } from "@/lib/schemas";

const Limit = z.number().min(1, "ใส่ตั้งแต่ 1 ขึ้นไป").max(1_000_000);
export const WatchBody = z.object({
  enabled: z.boolean(),
  /** Per person per day. */
  voidCount: z.number().int().min(1, "ใส่ตั้งแต่ 1 ขึ้นไป").max(1000),
  voidAmount: Limit,
  discountAmount: Limit,
  /** Per drawer, short or over. */
  cashDiff: Limit,
});
export type WatchBody = z.infer<typeof WatchBody>;
export const AlertParams = z.object({ alertId: Id });

export interface StaffAlert {
  id: string;
  date: string;
  kind: "voids" | "discounts" | "cash";
  times: number;
  /** Baht; for cash, counted less expected. */
  amount: number;
  person: string;
  /** About the reader, who may not clear it. */
  mine: boolean;
  checkedAt: string | null;
  checkedBy: string | null;
}
export interface BranchWatch {
  settings: WatchBody;
  canEdit: boolean;
  alerts: StaffAlert[];
}
