import { route } from "@/lib/api/route";
import { AcceptInvitationBody, InvitationParams } from "@/modules/access/schema";
import { acceptInvitation } from "@/modules/access/server/invitation-service";

/** POST /api/v1/invitations/:token/accept — join the shop; the owner may consent to the setup team. */
export const POST = route({ params: InvitationParams, body: AcceptInvitationBody }, ({ supabase, params, body }) =>
  acceptInvitation(supabase, params.token, body.setupConsent),
);
