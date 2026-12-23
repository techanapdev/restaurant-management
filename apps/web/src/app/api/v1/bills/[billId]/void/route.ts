import { after } from "next/server";
import { route } from "@/lib/api/route";
import { menuAfterBill } from "@/lib/line/menus";
import { BillParams, VoidBody } from "@/modules/checkout/schema";
import { voidBill } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/void — cancel a paid bill of today and refund it (order.void and bill.settle). */
export const POST = route({ params: BillParams, body: VoidBody }, ({ supabase, params, body }) => {
  after(() => menuAfterBill({ billId: params.billId })); // the member may be at another level now
  return voidBill(supabase, params.billId, body);
});
