import { route } from "@/lib/api/route";
import { PresetBody, TenantParams } from "@/modules/discounts/schema";
import { createPreset } from "@/modules/discounts/server/discounts-service";

/** POST /api/v1/tenants/:tenantId/discount-presets — a new preset button (promo.manage). */
export const POST = route({ params: TenantParams, body: PresetBody }, ({ supabase, params, body }) =>
  createPreset(supabase, params.tenantId, body),
);
