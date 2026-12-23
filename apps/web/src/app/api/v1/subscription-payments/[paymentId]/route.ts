import { route } from "@/lib/api/route";
import { SubscriptionPaymentParams } from "@/modules/subscription/schema";
import { getPayment } from "@/modules/subscription/server/subscription-service";

/** GET /api/v1/subscription-payments/:paymentId — a payment's state, checked with Omise while undecided (owner). */
export const GET = route({ params: SubscriptionPaymentParams }, ({ supabase, params }) => getPayment(supabase, params.paymentId));
