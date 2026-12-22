// Branch bill policy: VAT, service charge, who pays first at the counter, and the
// payment methods the till takes. Stored in branches.settings by the database
// function set_branch_billing (which repeats these limits).
import { z } from "zod";
import { PAYMENT_METHODS, type PaymentMethod } from "@/modules/checkout/payment-methods";
import type { PayTimingSettings } from "@/modules/pos/schema";
import { MAX_SERVICE_CHARGE_RATE, MAX_VAT_RATE } from "./limits";

export { BranchParams } from "@/lib/schemas";

const rate = (max: number) =>
  z.number().min(0).max(max).refine((r) => Math.abs(r * 10_000 - Math.round(r * 10_000)) < 1e-6, "ทศนิยมไม่เกิน 2 ตำแหน่งของเปอร์เซ็นต์");
const timing = z.enum(["before", "after"]);

export const BillingPolicyBody = z.object({
  billing: z.object({
    vatMode: z.enum(["none", "inclusive", "exclusive"]),
    vatRate: rate(MAX_VAT_RATE),
    serviceChargeRate: rate(MAX_SERVICE_CHARGE_RATE),
  }),
  payTiming: z.object({ dine_in: timing, takeaway: timing }),
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)).min(1, "เลือกวิธีรับชำระอย่างน้อย 1 วิธี").max(PAYMENT_METHODS.length),
});
export type BillingPolicyBody = z.infer<typeof BillingPolicyBody>;

export interface BranchBillingPolicy {
  branchName: string;
  billing: BillingPolicyBody["billing"];
  payTiming: PayTimingSettings;
  paymentMethods: PaymentMethod[];
  /** A PromptPay number is set (only the owner changes it after opening, on the payout page). */
  promptPayConfigured: boolean;
}
