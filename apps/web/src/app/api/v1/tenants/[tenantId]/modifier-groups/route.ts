import { route } from "@/lib/api/route";
import { ModifierGroupBody, TenantParams } from "@/modules/menu/schema";
import { listModifierGroups, saveModifierGroup } from "@/modules/menu/server/modifier-service";

/** GET /api/v1/tenants/:tenantId/modifier-groups — the brand's option groups. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => listModifierGroups(supabase, params.tenantId));

/** POST /api/v1/tenants/:tenantId/modifier-groups — new group with options and the items using it. */
export const POST = route({ params: TenantParams, body: ModifierGroupBody }, ({ supabase, params, body }) =>
  saveModifierGroup(supabase, params.tenantId, body),
);
