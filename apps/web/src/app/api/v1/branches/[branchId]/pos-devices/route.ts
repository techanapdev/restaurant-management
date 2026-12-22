import { route } from "@/lib/api/route";
import { BranchParams, RegisterDeviceBody } from "@/modules/pos-access/schema";
import { registerThisDevice } from "@/modules/pos-access/server/pos-access-service";

/** POST /api/v1/branches/:branchId/pos-devices — register the calling device to the branch. */
export const POST = route({ params: BranchParams, body: RegisterDeviceBody }, ({ supabase, params, body }) =>
  registerThisDevice(supabase, params.branchId, body.name),
);
