import { route } from "@/lib/api/route";
import { BillParams, ScanBody } from "@/modules/checkout/schema";
import { scanMember } from "@/modules/checkout/server/checkout-service";

/** POST /api/v1/bills/:billId/scan — put the member who showed a QR, and their coupon, on the bill (bill.settle). */
export const POST = route({ params: BillParams, body: ScanBody }, ({ supabase, params, body }) =>
  scanMember(supabase, params.billId, body.code),
);
