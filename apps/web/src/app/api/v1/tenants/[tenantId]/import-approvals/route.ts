import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { listOwnerImports } from "@/modules/imports/server/import-service";

/** GET /api/v1/tenants/:tenantId/import-approvals — imports the owner was asked about (owner only). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => listOwnerImports(supabase, params.tenantId));
