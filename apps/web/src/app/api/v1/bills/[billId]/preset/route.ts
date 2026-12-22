import { route } from "@/lib/api/route";
import { BillParams, PresetBody } from "@/modules/checkout/schema";
import { applyPreset } from "@/modules/checkout/server/checkout-service";

/** PUT /api/v1/bills/:billId/preset — a preset discount button (null removes it). */
export const PUT = route({ params: BillParams, body: PresetBody }, ({ supabase, params, body }) =>
  applyPreset(supabase, params.billId, body.presetId),
);
