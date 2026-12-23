import { route } from "@/lib/api/route";
import { MemberSearchBody, TenantParams } from "@/modules/members/schema";
import { listCustomers } from "@/modules/members/server/members-service";

/** POST /api/v1/tenants/:tenantId/members/search — a page of the shop's customers. A POST so names and phones stay out of URLs. */
export const POST = route({ params: TenantParams, body: MemberSearchBody }, ({ supabase, params, body }) => listCustomers(supabase, params.tenantId, body));
