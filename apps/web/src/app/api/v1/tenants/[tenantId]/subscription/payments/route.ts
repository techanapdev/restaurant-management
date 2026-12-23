import { route } from "@/lib/api/route";
import { PayBody, TenantParams } from "@/modules/subscription/schema";
import { startPayment } from "@/modules/subscription/server/subscription-service";

/** POST /api/v1/tenants/:tenantId/subscription/payments — pay a month or a year of a plan (owner). */
export const POST = route({ params: TenantParams, body: PayBody, maxBodyBytes: 2048 }, ({ supabase, params, body }) =>
  startPayment(supabase, params.tenantId, body));
