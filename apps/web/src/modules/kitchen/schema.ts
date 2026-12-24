import { z } from "zod";

export const ACTIVE_STATUSES = ["pending", "sent", "preparing", "ready"] as const;

export const KitchenQuery = z.object({ station: z.string().max(40).optional() });

export const UpdateItemBody = z.object({
  status: z.enum(["preparing", "ready", "served", "voided"]),
  voidReason: z.string().trim().max(200).optional(),
});
export type UpdateItemBody = z.infer<typeof UpdateItemBody>;

export interface KitchenItem {
  id: string;
  name: string;
  qty: number;
  note: string | null;
  stationKey: string | null;
  status: (typeof ACTIVE_STATUSES)[number] | "served" | "voided";
  statusAt: string;
  createdAt: string;
  order: { id: string; channel: string; note: string | null; table: string | null;
    /** Counter order with a queue number. */
    pickup: { number: string; called: boolean } | null };
}
