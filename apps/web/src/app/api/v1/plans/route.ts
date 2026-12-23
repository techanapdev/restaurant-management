import { route } from "@/lib/api/route";
import { PlanBody } from "@/modules/plans/schema";
import { savePlan } from "@/modules/plans/server/plan-service";

/** POST /api/v1/plans — create a plan (platform admins). */
export const POST = route({ body: PlanBody }, ({ supabase, body }) => savePlan(supabase, null, body));
