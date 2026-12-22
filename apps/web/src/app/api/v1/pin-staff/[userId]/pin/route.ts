import { route } from "@/lib/api/route";
import { ResetPinBody, StaffParams } from "@/modules/pos-access/schema";
import { resetPin } from "@/modules/pos-access/server/pos-access-service";

/** PUT /api/v1/pin-staff/:userId/pin — set a new PIN (also unlocks). */
export const PUT = route({ params: StaffParams, body: ResetPinBody }, ({ supabase, params, body }) =>
  resetPin(supabase, params.userId, body.pin),
);
