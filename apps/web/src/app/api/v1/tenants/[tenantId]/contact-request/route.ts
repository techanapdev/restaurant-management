import { route } from "@/lib/api/route";
import { TenantParams } from "@/lib/schemas";
import { requestContact } from "@/modules/contact/server/contact-service";
import { ContactRequestBody } from "@/modules/requests/schema";

/** POST /api/v1/tenants/:tenantId/contact-request — ask the partner or our team to get in touch (one open request per shop). */
export const POST = route({ params: TenantParams, body: ContactRequestBody }, ({ supabase, params, body }) =>
  requestContact(supabase, params.tenantId, body),
);
