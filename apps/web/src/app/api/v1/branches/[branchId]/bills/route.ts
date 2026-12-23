import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/checkout/schema";
import { dayBills } from "@/modules/checkout/server/checkout-service";

/** GET /api/v1/branches/:branchId/bills — today's paid and cancelled bills (bill.read). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => dayBills(supabase, params.branchId));
