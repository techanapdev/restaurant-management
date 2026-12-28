import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/search/schema";
import { getSearchIndex } from "@/modules/search/server/search-service";

/** GET /api/v1/tenants/:tenantId/search — what the search box can find in this shop for the signed-in user. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getSearchIndex(supabase, params.tenantId));
