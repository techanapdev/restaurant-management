import { route } from "@/lib/api/route";
import { BillParams, CreditNoteBody } from "@/modules/checkout/schema";
import { getCreditNotes, issueCreditNote } from "@/modules/checkout/server/checkout-service";

/** GET /api/v1/bills/:billId/credit-notes — the bill's tax invoice in short and its credit notes, for reprints. */
export const GET = route({ params: BillParams }, ({ supabase, params }) => getCreditNotes(supabase, params.billId));

/** POST /api/v1/bills/:billId/credit-notes — credit all or part of the invoice and record the refund (managers). */
export const POST = route({ params: BillParams, body: CreditNoteBody }, ({ supabase, params, body }) =>
  issueCreditNote(supabase, params.billId, body),
);
