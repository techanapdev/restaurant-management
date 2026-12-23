import { route } from "@/lib/api/route";
import { PartnerParams, UpdatePartnerBody } from "@/modules/partners/schema";
import { updatePartner } from "@/modules/partners/server/partner-service";

/** PATCH /api/v1/partners/:partnerId — rename, suspend or reactivate (platform admins). */
export const PATCH = route({ params: PartnerParams, body: UpdatePartnerBody }, ({ supabase, params, body }) =>
  updatePartner(supabase, params.partnerId, body));
