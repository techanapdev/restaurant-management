import { route } from "@/lib/api/route";
import { PartnerInvitationParams } from "@/modules/partners/schema";
import { revokeInvitation } from "@/modules/partners/server/partner-service";

/** DELETE /api/v1/partners/:partnerId/invitations/:invitationId — the link stops working (platform admins). */
export const DELETE = route({ params: PartnerInvitationParams }, ({ supabase, params }) =>
  revokeInvitation(supabase, params.partnerId, params.invitationId));
