import { route } from "@/lib/api/route";
import { ShopParams, ShopTermsBody } from "@/modules/plans/schema";
import { saveShopTerms } from "@/modules/plans/server/plan-service";

/** PUT /api/v1/tenants/:tenantId/terms — a shop's plan and its own terms (platform admins). */
export const PUT = route({ params: ShopParams, body: ShopTermsBody }, ({ supabase, params, body }) => saveShopTerms(supabase, params.tenantId, body));
