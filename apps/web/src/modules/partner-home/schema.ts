import { z } from "zod";
import type { PartnerShopFacts } from "@rm/platform/partners";

const Day = z.iso.date();
export const BillingBody = z.object({
  cycle: z.enum(["monthly", "yearly"]),
  /** Baht per round. */
  fee: z.number().positive("ใส่ค่าบริการ").max(10_000_000).multipleOf(0.01),
  dueOn: Day,
});
export type BillingBody = z.infer<typeof BillingBody>;
/** The round being paid, so pressing twice counts once. */
export const ReceivedBody = z.object({ dueOn: Day });

export interface PartnerShop extends PartnerShopFacts {
  id: string;
  name: string;
  plan: string;
  /** My own setup access, if it is open now. */
  accessUntil: string | null;
  billing: { cycle: "monthly" | "yearly"; fee: number; dueOn: string; lastPaidAt: string | null } | null;
}
export interface PartnerHome {
  today: string;
  partners: Array<{
    id: string;
    name: string;
    openRequests: number;
    /** Shops this partner sold that pay us. */
    commission: { rate: number; shops: number; month: number; total: number };
    shops: PartnerShop[];
  }>;
}
