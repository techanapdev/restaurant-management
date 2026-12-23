import { route } from "@/lib/api/route";
import { BillParams, VoidBody } from "@/modules/checkout/schema";
import { voidBill } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/void — cancel a paid bill of today and refund it (order.void and bill.settle). */
export const POST = route({ params: BillParams, body: VoidBody }, ({ supabase, params, body }) => voidBill(supabase, params.billId, body));
