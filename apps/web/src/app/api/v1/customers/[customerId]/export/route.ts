import { route } from "@/lib/api/route";
import { CustomerParams } from "@/modules/members/schema";
import { exportMember } from "@/modules/members/server/members-service";

/** POST /api/v1/customers/:customerId/export — one member's data for their request (member.manage; audit-logged). */
export const POST = route({ params: CustomerParams }, ({ supabase, params }) => exportMember(supabase, params.customerId));
