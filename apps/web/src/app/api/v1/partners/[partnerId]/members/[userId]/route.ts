import { route } from "@/lib/api/route";
import { MemberParams } from "@/modules/partners/schema";
import { removeMember } from "@/modules/partners/server/partner-service";

/** DELETE /api/v1/partners/:partnerId/members/:userId — off the team; their shop access ends now (platform admins). */
export const DELETE = route({ params: MemberParams }, ({ supabase, params }) => removeMember(supabase, params.partnerId, params.userId));
