import { route } from "@/lib/api/route";
import { RewardBody, RewardParams } from "@/modules/member-area/schema";
import { updateReward } from "@/modules/member-area/server/member-area-service";

/** PUT /api/v1/rewards/:rewardId — change its price in points, how many are left, or turn it off (promo.manage). */
export const PUT = route({ params: RewardParams, body: RewardBody }, ({ supabase, params, body }) => updateReward(supabase, params.rewardId, body));
