import { route } from "@/lib/api/route";
import { BuffetPackageBody, TenantParams } from "@/modules/buffet/schema";
import { getBuffetAdmin, saveBuffetPackage } from "@/modules/buffet/server/buffet-service";

/** GET /api/v1/tenants/:tenantId/buffet-packages — packages, items and branch prices. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getBuffetAdmin(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/buffet-packages — new package (menu.write). */
export const POST = route({ params: TenantParams, body: BuffetPackageBody }, ({ supabase, params, body }) =>
  saveBuffetPackage(supabase, params.tenantId, body),
);
