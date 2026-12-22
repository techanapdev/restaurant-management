import { route } from "@/lib/api/route";
import { CustomerParams } from "@/modules/members/schema";
import { eraseMember } from "@/modules/members/server/members-service";

/** DELETE /api/v1/customers/:customerId — erase a member on their request; bills stay without them (member.manage). */
export const DELETE = route({ params: CustomerParams }, ({ supabase, params }) => eraseMember(supabase, params.customerId));
