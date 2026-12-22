import { route } from "@/lib/api/route";
import { BranchParams } from "@/lib/schemas";
import { CreateAreaBody } from "@/modules/floor/schema";
import { createArea } from "@/modules/floor/server/floor-service";

/** POST /api/v1/branches/:branchId/floor-areas — add a room / floor to the floor plan. */
export const POST = route({ params: BranchParams, body: CreateAreaBody }, ({ supabase, params, body }) =>
  createArea(supabase, params.branchId, body),
);
