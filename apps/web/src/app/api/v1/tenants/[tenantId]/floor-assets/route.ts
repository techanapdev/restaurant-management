import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { AssetBody } from "@/modules/floor/schema";
import { createAsset } from "@/modules/floor/server/floor-service";

/** POST /api/v1/tenants/:tenantId/floor-assets — add the shop's own thing to put on plans. */
export const POST = route({ params: TenantParams, body: AssetBody }, ({ supabase, params, body }) =>
  createAsset(supabase, params.tenantId, body),
);
