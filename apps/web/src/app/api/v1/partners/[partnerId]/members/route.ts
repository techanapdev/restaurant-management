import { route } from "@/lib/api/route";
import { MemberEmailBody, PartnerParams } from "@/modules/partners/schema";
import { addMember } from "@/modules/partners/server/partner-service";

/** POST /api/v1/partners/:partnerId/members — add an existing account by email (platform admins). */
export const POST = route({ params: PartnerParams, body: MemberEmailBody }, ({ supabase, params, body }) =>
  addMember(supabase, params.partnerId, body.email));
