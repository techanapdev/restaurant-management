import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { OpenImportBody } from "@/modules/imports/schema";
import { listImports, openImport } from "@/modules/imports/server/import-service";

/** GET /api/v1/tenants/:tenantId/imports — the shop's imports (setup team with the owner's access). */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => listImports(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/imports — start one. A shop has one open at a time. */
export const POST = route({ params: TenantParams, body: OpenImportBody }, ({ supabase, params, body }) =>
  openImport(supabase, params.tenantId, body));
