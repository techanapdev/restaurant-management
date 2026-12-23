import { route } from "@/lib/api/route";
import { TaxInfoBody, TenantParams } from "@/modules/tax-info/schema";
import { getTaxInfo, saveTaxInfo } from "@/modules/tax-info/server/tax-info-service";

/** GET /api/v1/tenants/:tenantId/tax-info — VAT registration, tax id, branch addresses, and what is missing. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getTaxInfo(supabase, params.tenantId));

/** PUT /api/v1/tenants/:tenantId/tax-info — save them (tenant.update). */
export const PUT = route({ params: TenantParams, body: TaxInfoBody }, ({ supabase, params, body }) =>
  saveTaxInfo(supabase, params.tenantId, body),
);
