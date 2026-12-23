import { route } from "@/lib/api/route";
import { TierBody, TierParams } from "@/modules/tiers/schema";
import { deleteTier, updateTier } from "@/modules/tiers/server/tiers-service";

/** PUT /api/v1/member-tiers/:tierId — change a level (promo.manage). */
export const PUT = route({ params: TierParams, body: TierBody }, ({ supabase, params, body }) => updateTier(supabase, params.tierId, body));

/** DELETE /api/v1/member-tiers/:tierId — remove a level nothing uses (promo.manage). */
export const DELETE = route({ params: TierParams }, ({ supabase, params }) => deleteTier(supabase, params.tierId));
