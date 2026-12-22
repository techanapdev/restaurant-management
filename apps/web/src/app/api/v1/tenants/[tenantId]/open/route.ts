import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/shop/schema";
import { openShop } from "@/modules/shop/server/shop-service";

/** POST /api/v1/tenants/:tenantId/open — the owner opens the shop (payout locks to the owner). */
export const POST = route({ params: TenantParams }, ({ supabase, params }) => openShop(supabase, params.tenantId));
