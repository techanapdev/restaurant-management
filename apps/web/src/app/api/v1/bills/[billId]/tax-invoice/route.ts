import { route } from "@/lib/api/route";
import { BillParams, TaxInvoiceBody } from "@/modules/checkout/schema";
import { getTaxInvoice, issueTaxInvoice } from "@/modules/checkout/server/checkout-service";

/** GET /api/v1/bills/:billId/tax-invoice — the issued invoice, for a reprint. */
export const GET = route({ params: BillParams }, ({ supabase, params }) => getTaxInvoice(supabase, params.billId));

/** POST /api/v1/bills/:billId/tax-invoice — issue the full tax invoice (paid bills; reprint returns the same). */
export const POST = route({ params: BillParams, body: TaxInvoiceBody }, ({ supabase, params, body }) =>
  issueTaxInvoice(supabase, params.billId, body),
);
