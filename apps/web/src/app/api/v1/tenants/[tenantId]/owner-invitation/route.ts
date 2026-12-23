import { route } from "@/lib/api/route";
import { ReissueInvitationBody, TenantParams } from "@/modules/access/schema";
import { reissueOwnerInvitation } from "@/modules/access/server/setup-service";

/** POST /api/v1/tenants/:tenantId/owner-invitation — a new owner link; the old one stops working. */
export const POST = route({ params: TenantParams, body: ReissueInvitationBody }, ({ supabase, params, body }) =>
  reissueOwnerInvitation(supabase, params.tenantId, body.email));
