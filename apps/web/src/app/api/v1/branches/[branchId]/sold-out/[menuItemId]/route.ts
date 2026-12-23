import { route } from "@/lib/api/route";
import { SoldOutBody, SoldOutParams } from "@/modules/sold-out/schema";
import { setItemSoldOut } from "@/modules/sold-out/server/sold-out-service";

/** PUT /api/v1/branches/:branchId/sold-out/:menuItemId — mark a dish sold out at this branch, or bring it back. */
export const PUT = route({ params: SoldOutParams, body: SoldOutBody }, ({ supabase, params, body }) =>
  setItemSoldOut(supabase, params.branchId, params.menuItemId, body.state),
);
