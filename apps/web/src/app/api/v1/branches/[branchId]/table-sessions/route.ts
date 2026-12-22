import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { OpenSessionBody } from "@/modules/floor/schema";
import { openSession } from "@/modules/floor/server/floor-service";

/** POST /api/v1/branches/:branchId/table-sessions — seat a party at one or more tables. */
export const POST = route({ params: BranchParams, body: OpenSessionBody }, ({ supabase, params, body }) =>
  openSession(supabase, params.branchId, body),
);
