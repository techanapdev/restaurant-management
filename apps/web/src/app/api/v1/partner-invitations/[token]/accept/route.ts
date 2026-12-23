import { route } from "@/lib/api/route";
import { beginSession } from "@/lib/session-life";
import { PartnerTokenParams } from "@/modules/partners/schema";
import { acceptPartnerInvitation } from "@/modules/partners/server/partner-service";

/** POST /api/v1/partner-invitations/:token/accept — join the partner's team with the invited email. */
export const POST = route({ params: PartnerTokenParams }, async ({ supabase, params }) => {
  const joined = await acceptPartnerInvitation(supabase, params.token);
  await beginSession(supabase); // the new role decides how long this sign-in lasts
  return joined;
});
