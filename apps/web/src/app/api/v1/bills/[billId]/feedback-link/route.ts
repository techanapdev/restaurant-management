import { route } from "@/lib/api/route";
import { BillParams } from "@/modules/feedback/schema";
import { billFeedbackLink } from "@/modules/feedback/server/feedback-service";

/** POST /api/v1/bills/:billId/feedback-link — the bill's rating code for the customer (bill.settle), or null. */
export const POST = route({ params: BillParams }, ({ supabase, params }) => billFeedbackLink(supabase, params.billId));
