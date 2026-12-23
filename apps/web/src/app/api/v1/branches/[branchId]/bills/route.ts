import { route } from "@/lib/api/route";
import { BranchParams, DayBillsQuery } from "@/modules/checkout/schema";
import { dayBills } from "@/modules/checkout/server/checkout-service";

/** GET /api/v1/branches/:branchId/bills?date= — a day's paid and cancelled bills (bill.read; another day than today: report.read). */
export const GET = route({ params: BranchParams, query: DayBillsQuery }, ({ supabase, params, query }) => dayBills(supabase, params.branchId, query.date));
