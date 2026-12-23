import { route } from "@/lib/api/route";
import { MemberEmailBody, PartnerParams } from "@/modules/partners/schema";
import { inviteMember } from "@/modules/partners/server/partner-service";

/** POST /api/v1/partners/:partnerId/invitations — a link to join the team, returned once (platform admins). */
export const POST = route({ params: PartnerParams, body: MemberEmailBody }, ({ supabase, params, body }) =>
  inviteMember(supabase, params.partnerId, body.email));
