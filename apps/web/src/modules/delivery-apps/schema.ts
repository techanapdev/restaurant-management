import { DELIVERY_APPS, DELIVERY_REF_MAX, PAYOUT_FIELDS, PAYOUT_MAX_LINES, type DeliveryApp, type DeliveryRates, type PayoutField, type PayoutLineKind } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";

export const DeliveryAppsBody = z.object({
  /** Commission in percent; an app left out is not offered at the POS. */
  rates: z.partialRecord(z.enum(DELIVERY_APPS.map((a) => a.key)), z.number().min(0, "GP ต้องไม่ติดลบ").max(100, "GP ต้องไม่เกิน 100")),
});
export type DeliveryAppsBody = z.infer<typeof DeliveryAppsBody>;
export const DeliveryReportQuery = z.object({ from: z.iso.date(), to: z.iso.date() });
export type DeliveryReportQuery = z.infer<typeof DeliveryReportQuery>;

export interface DeliveryAppSales {
  app: DeliveryApp;
  orders: number;
  /** Baht. The fee is worked out at today's rate. */
  sales: number;
  rate: number;
  fee: number;
  net: number;
}
export type { DeliveryRates };

const Amount = z.number().min(-1_000_000).max(1_000_000);
/** The lines read from an app's report, on the shop's device. Amounts in baht. */
export const StatementBody = z.object({
  id: Id,
  app: z.enum(DELIVERY_APPS.map((a) => a.key)),
  fileName: z.string().trim().min(1).max(200),
  /** SHA-256 of the file: the same file is refused the second time. */
  fileHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** The heading each field was read from. */
  columns: z.partialRecord(z.enum(PAYOUT_FIELDS.map((f) => f.key)), z.string().max(100)),
  lines: z.array(z.object({
    kind: z.enum(["order", "cancelled", "other"]),
    ref: z.string().min(1).max(DELIVERY_REF_MAX).nullable(),
    date: z.iso.date(),
    gross: Amount,
    fee: Amount,
    net: Amount,
    label: z.string().min(1).max(60).nullable(),
  })).min(1, "ไม่พบรายการในไฟล์").max(PAYOUT_MAX_LINES),
});
export type StatementBody = z.infer<typeof StatementBody>;
export const StatementParams = z.object({ branchId: Id, statementId: Id });
/** What reached the bank for one report; null when not checked yet. */
export const ReceivedBody = z.object({ received: z.number().min(0).max(100_000_000).nullable() });
export type ReceivedBody = z.infer<typeof ReceivedBody>;

export interface Statement {
  id: string;
  app: DeliveryApp;
  fileName: string;
  columns: Partial<Record<PayoutField, string>>;
  from: string;
  to: string;
  orders: number;
  net: number;
  received: number | null;
}
/** Everything to compare over some days, with a day either side. Baht. */
export interface PayoutData {
  statements: Statement[];
  lines: Array<{ app: DeliveryApp; kind: PayoutLineKind; ref: string | null; date: string; gross: number; fee: number; net: number; label: string | null }>;
  bills: Array<{ id: string; app: DeliveryApp; ref: string | null; date: string; total: number }>;
}
