import { route } from "@/lib/api/route";
import { DecideTransferBody, RequestParams } from "@/modules/staff-transfers/schema";
import { decideTransfer } from "@/modules/staff-transfers/server/staff-transfers-service";

/** POST /api/v1/tenants/:tenantId/staff-transfers/:requestId/decision — the receiving branch approves or rejects. */
export const POST = route({ params: RequestParams, body: DecideTransferBody }, ({ supabase, params, body }) =>
  decideTransfer(supabase, params.requestId, body.approve, body.note),
);
