import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { AccountingQuery } from "@/modules/accounting/schema";
import { getAccountingMonth } from "@/modules/accounting/server/accounting-service";

/** GET /api/v1/branches/:branchId/accounting?month=2026-12 — the month's paid bills and credit notes (report.read). */
export const GET = route({ params: BranchParams, query: AccountingQuery }, ({ supabase, params, query }) =>
  getAccountingMonth(supabase, params.branchId, query.month),
);
