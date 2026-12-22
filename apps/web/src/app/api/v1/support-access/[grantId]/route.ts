import { route } from "@/lib/api/route";
import { GrantParams } from "@/modules/access/schema";
import { revokeSupportAccess } from "@/modules/access/server/support-service";

/** DELETE /api/v1/support-access/:grantId — end the access now. */
export const DELETE = route({ params: GrantParams }, ({ supabase, params }) => revokeSupportAccess(supabase, params.grantId));
