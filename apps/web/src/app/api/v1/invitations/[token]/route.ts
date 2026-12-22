import { publicRoute } from "@/lib/api/route";
import { InvitationParams } from "@/modules/access/schema";
import { getInvitation } from "@/modules/access/server/invitation-service";

/** GET /api/v1/invitations/:token — what the invitation is for (no sign-in needed). */
export const GET = publicRoute({ params: InvitationParams }, ({ supabase, params }) => getInvitation(supabase, params.token));
