import { route } from "@/lib/api/route";
import { RequestTransferBody, TenantParams } from "@/modules/staff-transfers/schema";
import { getStaffTransfers, requestTransfer } from "@/modules/staff-transfers/server/staff-transfers-service";

/** GET /api/v1/tenants/:tenantId/staff-transfers — moves and loans I can see, plus what I can ask for. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getStaffTransfers(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/staff-transfers — ask to move or lend someone (source branch manager). */
export const POST = route({ params: TenantParams, body: RequestTransferBody }, ({ supabase, body }) =>
  requestTransfer(supabase, body),
);
