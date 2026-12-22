import { route } from "@/lib/api/route";
import { TenantParams } from "@/modules/staff/schema";
import { getStaffOverview } from "@/modules/staff/server/staff-service";

/** GET /api/v1/tenants/:tenantId/staff — staff, open invitations and the roles the caller can give. */
export const GET = route({ params: TenantParams }, ({ supabase, params }) => getStaffOverview(supabase, params.tenantId));
