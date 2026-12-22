import { route } from "@/lib/api/route";
import { AdjustPointsBody, CustomerParams } from "@/modules/members/schema";
import { adjustPoints } from "@/modules/members/server/members-service";

/** POST /api/v1/customers/:customerId/points — add or remove points with a reason (member.manage). */
export const POST = route({ params: CustomerParams, body: AdjustPointsBody }, ({ supabase, params, body }) =>
  adjustPoints(supabase, params.customerId, body),
);
