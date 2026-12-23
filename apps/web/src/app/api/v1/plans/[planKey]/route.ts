import { route } from "@/lib/api/route";
import { PlanBody, PlanParams } from "@/modules/plans/schema";
import { savePlan } from "@/modules/plans/server/plan-service";

/** PUT /api/v1/plans/:planKey — change a plan (platform admins). Shops on it keep their terms until they next pay. */
export const PUT = route({ params: PlanParams, body: PlanBody }, ({ supabase, params, body }) => savePlan(supabase, params.planKey, body));
