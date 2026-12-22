import { route } from "@/lib/api/route";
import { InviteStaffBody, TenantParams } from "@/modules/staff/schema";
import { inviteStaff } from "@/modules/staff/server/staff-service";

/** POST /api/v1/tenants/:tenantId/staff/invitations — invite someone by email; returns the link token. */
export const POST = route({ params: TenantParams, body: InviteStaffBody }, ({ supabase, params, body }) =>
  inviteStaff(supabase, params.tenantId, body),
);
