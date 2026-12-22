import { route } from "@/lib/api/route";
import { GrantParams } from "@/modules/access/schema";
import { renewSupportAccess } from "@/modules/access/server/support-service";

/** POST /api/v1/support-access/:grantId/renew — another 30 days (owner only). */
export const POST = route({ params: GrantParams }, ({ supabase, params }) => renewSupportAccess(supabase, params.grantId));
