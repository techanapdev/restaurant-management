import { route } from "@/lib/api/route";
import { RequestParams } from "@/modules/staff-transfers/schema";
import { cancelTransfer } from "@/modules/staff-transfers/server/staff-transfers-service";

/** POST /api/v1/tenants/:tenantId/staff-transfers/:requestId/cancel — whoever asked withdraws a pending request. */
export const POST = route({ params: RequestParams }, ({ supabase, params }) => cancelTransfer(supabase, params.requestId));
