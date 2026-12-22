import { route } from "@/lib/api/route";
import { PresetBody, PresetParams } from "@/modules/discounts/schema";
import { deletePreset, updatePreset } from "@/modules/discounts/server/discounts-service";

/** PUT /api/v1/discount-presets/:presetId — rename, change the value, hide or show. */
export const PUT = route({ params: PresetParams, body: PresetBody }, ({ supabase, params, body }) =>
  updatePreset(supabase, params.presetId, body),
);

/** DELETE /api/v1/discount-presets/:presetId — bills that used it keep their discount. */
export const DELETE = route({ params: PresetParams }, ({ supabase, params }) => deletePreset(supabase, params.presetId));
