import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/tiers/schema";
import { runSync } from "@/modules/tiers/server/line-menu-service";

/** POST /api/v1/tenants/:tenantId/line-menus/sync — give up to 500 members the menu of their level; ask again while `more` (promo.manage). */
export const POST = route({ params: TenantParams }, ({ supabase, params }) => runSync(supabase, params.tenantId));
