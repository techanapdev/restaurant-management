import { z } from "zod";
import { Id } from "@/lib/schemas";
import type { PartnerShopFacts } from "@rm/platform/partners";

const Day = z.iso.date();
export const BillingBody = z.object({
  cycle: z.enum(["monthly", "yearly"]),
  /** Baht per round. */
  fee: z.number().positive("ใส่ค่าบริการ").max(10_000_000).multipleOf(0.01),
  dueOn: Day,
});
export type BillingBody = z.infer<typeof BillingBody>;
/** The round being paid, so pressing twice counts once, and the amount shown when it was confirmed. */
export const ReceivedBody = z.object({ dueOn: Day, fee: z.number().positive() });
export type ReceivedBody = z.infer<typeof ReceivedBody>;

export const PartnerParams = z.object({ partnerId: Id });
export const ReceiptParams = z.object({ receiptId: Id });
export const CancelBody = z.object({ reason: z.string().trim().min(3, "ใส่เหตุผลอย่างน้อย 3 ตัวอักษร").max(200) });
export const ReceiptQuery = z.object({
  shop: Id.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  size: z.coerce.number().int().min(1).max(200).default(20),
});
export type ReceiptQuery = z.infer<typeof ReceiptQuery>;
/** The history page's address: anything unusable falls back to all shops, first page. */
export const ReceiptSearch = z.object({
  partner: Id.optional().catch(undefined),
  shop: Id.optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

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

/** One round received. Cancelled ones stay, but count for nothing. */
export interface Receipt {
  id: string;
  /** As it was then. */
  shopName: string;
  dueOn: string;
  cycle: "monthly" | "yearly";
  amount: number;
  receivedAt: string;
  recordedBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  /** Only a shop's last receipt can be cancelled. */
  canCancel: boolean;
}
export interface ReceiptPage { total: number; rows: Receipt[] }
export interface PartnerIncome {
  /** The last 12, oldest first ("2026-12"). */
  months: Array<{ month: string; amount: number; receipts: number }>;
  shops: Array<{ id: string; name: string }>;
}
