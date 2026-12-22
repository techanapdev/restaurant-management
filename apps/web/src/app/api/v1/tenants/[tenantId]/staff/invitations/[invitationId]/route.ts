import { route } from "@/lib/api/route";
import { InvitationParams } from "@/modules/staff/schema";
import { revokeInvitation } from "@/modules/staff/server/staff-service";

/** DELETE /api/v1/tenants/:tenantId/staff/invitations/:invitationId — the link stops working. */
export const DELETE = route({ params: InvitationParams }, ({ supabase, params }) => revokeInvitation(supabase, params.invitationId));
