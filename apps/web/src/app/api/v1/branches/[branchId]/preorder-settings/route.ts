import { route } from "@/lib/api/route";
import { BranchParams, SettingsBody } from "@/modules/preorder/schema";
import { saveSettings } from "@/modules/preorder/server/preorder-service";

/** PUT /api/v1/branches/:branchId/preorder-settings — how the branch takes orders ahead (branch.settings). */
export const PUT = route({ params: BranchParams, body: SettingsBody }, ({ supabase, params, body }) => saveSettings(supabase, params.branchId, body));
