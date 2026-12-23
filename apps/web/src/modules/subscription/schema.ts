import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const SubscriptionPaymentParams = z.object({ paymentId: Id });

const chosen = {
  planKey: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  cycle: z.enum(["monthly", "yearly"]),
  /** The price on the page (baht); the payment is refused when it has changed since. */
  amount: z.number().positive(),
};
export const PayBody = z.discriminatedUnion("method", [
  z.object({ method: z.literal("promptpay"), ...chosen }),
  z.object({
    method: z.literal("card"),
    ...chosen,
    /** One-time token from Omise.js: card numbers never reach our server. */
    token: z.string().regex(/^tokn_[a-z0-9_]{5,60}$/),
    /** Keep the card with Omise and charge it every month or year. */
    autoRenew: z.boolean(),
  }),
]);
export type PayBody = z.infer<typeof PayBody>;
export const AutoRenewBody = z.object({ on: z.boolean() });

export type PaymentState = "pending" | "successful" | "failed" | "expired";

export interface SubscriptionPayment {
  id: string;
  status: PaymentState;
  /** Why it failed, for the person paying. */
  message: string | null;
  /** The bank's confirmation page (3-D Secure), while pending. */
  authorizeUrl: string | null;
  /** PromptPay QR image, while pending. */
  qrUrl: string | null;
}

export interface Subscription {
  /** Online payment is switched on for this installation. */
  payable: boolean;
  status: "trial" | "active" | "suspended" | "closed";
  planKey: string;
  paidUntil: string | null;
  card: { brand: string; lastDigits: string; autoRenew: boolean } | null;
  payments: Array<{ id: string; planName: string; amount: number; method: "promptpay" | "card"; automatic: boolean; status: PaymentState; createdAt: string; periodEnd: string | null }>;
}
