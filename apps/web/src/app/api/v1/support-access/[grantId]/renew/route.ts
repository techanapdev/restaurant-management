import { route } from "@/lib/api/route";
import { GrantParams, RenewQuery } from "@/modules/access/schema";
import { renewSupportAccess } from "@/modules/access/server/support-service";

/** POST /api/v1/support-access/:grantId/renew?days=30 — so many days from now, 30 when not said (owner only). */
export const POST = route({ params: GrantParams, query: RenewQuery }, ({ supabase, params, query }) =>
  renewSupportAccess(supabase, params.grantId, query.days));
