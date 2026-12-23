import { route } from "@/lib/api/route";
import { beginSession } from "@/lib/session-life";
import { AcceptInvitationBody, InvitationParams } from "@/modules/access/schema";
import { acceptInvitation } from "@/modules/access/server/invitation-service";

/** POST /api/v1/invitations/:token/accept — join the shop; the owner may consent to the setup team. */
export const POST = route({ params: InvitationParams, body: AcceptInvitationBody }, async ({ supabase, params, body }) => {
  const joined = await acceptInvitation(supabase, params.token, body.setupConsent);
  await beginSession(supabase); // the new role decides how long this sign-in lasts
  return joined;
});
