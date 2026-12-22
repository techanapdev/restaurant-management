import { route } from "@/lib/api/route";
import { BranchParams, ReceiptPrinterBody } from "@/modules/printing/schema";
import { setReceiptPrinter } from "@/modules/printing/server/printing-service";

/** PUT /api/v1/branches/:branchId/receipt-printer — null: receipts print on the cashier's device. */
export const PUT = route({ params: BranchParams, body: ReceiptPrinterBody }, ({ supabase, params, body }) =>
  setReceiptPrinter(supabase, params.branchId, body.printer as Parameters<typeof setReceiptPrinter>[2]),
);
