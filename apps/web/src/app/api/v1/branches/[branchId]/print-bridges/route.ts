import { route } from "@/lib/api/route";
import { BranchParams, NewBridgeBody } from "@/modules/printing/schema";
import { createBridge } from "@/modules/printing/server/printing-service";

/** POST /api/v1/branches/:branchId/print-bridges — add a bridge; the token is returned once. */
export const POST = route({ params: BranchParams, body: NewBridgeBody }, ({ supabase, params, body }) =>
  createBridge(supabase, params.branchId, body.name),
);
