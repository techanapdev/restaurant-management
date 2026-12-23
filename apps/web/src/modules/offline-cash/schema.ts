import { z } from "zod";
import type { OfflineSnapshot } from "@rm/restaurant";
import { Id } from "@/lib/schemas";

const Satang = z.number().int().min(0).max(1_000_000_000);

/** Cash taken offline, as the device stored it (satang). */
export const OfflinePaymentBody = z.object({
  id: Id,
  sessionId: Id,
  label: z.string().max(80),
  drawerId: Id,
  total: Satang.min(1).max(100_000_000),
  tendered: Satang,
  takenBy: Id,
  /** Both by the device's clock: the server uses only the time between them. */
  takenAt: z.iso.datetime(),
  sentAt: z.iso.datetime(),
  deviceId: z.string().max(64),
  lines: z.array(z.object({
    itemId: Id.nullable(),
    name: z.string().max(300),
    qty: z.number().positive().max(100_000),
    unitPrice: Satang,
  })).min(1).max(500),
}).refine((p) => p.tendered >= p.total, { message: "รับเงินมาน้อยกว่ายอด", path: ["tendered"] });
export type OfflinePaymentBody = z.infer<typeof OfflinePaymentBody>;

export interface OfflinePaymentResult {
  id: string;
  status: "settled" | "needs_review" | "accepted" | "handled";
  reasons: ReviewReason[];
  billId: string | null;
}

/** The snapshot as the server gives it; the device adds when it saved it. */
export type SnapshotDto = Omit<OfflineSnapshot, "savedAt">;

export type ReviewReason =
  | "drawer_closed" | "day_closed" | "table_missing" | "already_paid" | "table_closed" | "partly_paid" | "split_bills"
  | "order_refused" | "table_changed" | "total_differs" | "refused";

export const OfflinePaymentParams = z.object({ paymentId: Id });
export const ResolveBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), shortfall: z.enum(["owed", "discount"]).default("owed"), note: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal("handled"), note: z.string().trim().min(1, "ระบุว่าจัดการเงินก้อนนี้อย่างไร").max(300) }),
]);
export type ResolveBody = z.input<typeof ResolveBody>;
export type ResolveInput = z.output<typeof ResolveBody>;

/** One row of the managers' list (amounts in baht). */
export interface OfflinePaymentRow {
  id: string;
  sessionId: string;
  label: string;
  status: OfflinePaymentResult["status"];
  reasons: ReviewReason[];
  /** What a checkout rule answered, when that is why. */
  problem: string | null;
  amount: number;
  serverTotal: number | null;
  lines: Array<{ itemId: string | null; name: string; qty: number; unitPrice: number }>;
  takenAt: string;
  syncedAt: string;
  takenBy: string;
  /** Who was signed in when it was sent, if someone else. */
  syncedBy: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  note: string | null;
  canAccept: boolean;
}
