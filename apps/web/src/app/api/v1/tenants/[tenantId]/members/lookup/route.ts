import { route } from "@/lib/api/route";
import { MemberLookupBody, TenantParams } from "@/modules/members/schema";
import { memberByPhone } from "@/modules/members/server/members-service";

/** POST /api/v1/tenants/:tenantId/members/lookup — find (or, with a name, add) a member by phone. */
export const POST = route({ params: TenantParams, body: MemberLookupBody }, ({ supabase, params, body }) =>
  memberByPhone(supabase, params.tenantId, body),
);
