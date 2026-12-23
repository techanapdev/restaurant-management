import { route } from "@/lib/api/route";
import { BranchParams, SettingsBody } from "@/modules/reservations/schema";
import { saveSettings } from "@/modules/reservations/server/reservations-service";

/** PUT /api/v1/branches/:branchId/reservation-settings — booking rules of the branch (branch.settings). */
export const PUT = route({ params: BranchParams, body: SettingsBody }, ({ supabase, params, body }) =>
  saveSettings(supabase, params.branchId, body),
);
