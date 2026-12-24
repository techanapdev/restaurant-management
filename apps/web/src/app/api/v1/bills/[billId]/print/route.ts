import { route } from "@/lib/api/route";
import { BillParams, PrintDocumentBody } from "@/modules/printing/schema";
import { printDocument } from "@/modules/printing/server/printing-service";

/** POST /api/v1/bills/:billId/print — queue the receipt / tax invoice text for the branch's receipt printer. */
export const POST = route({ params: BillParams, body: PrintDocumentBody, maxBodyBytes: 32 * 1024 }, ({ supabase, params, body }) =>
  printDocument(supabase, params.billId, body.text, body.feedback),
);
