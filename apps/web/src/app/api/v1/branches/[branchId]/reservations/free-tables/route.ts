import { route } from "@/lib/api/route";
import { BranchParams, FreeTablesQuery } from "@/modules/reservations/schema";
import { freeTables } from "@/modules/reservations/server/reservations-service";

/** GET /api/v1/branches/:branchId/reservations/free-tables?startsAt&minutes — tables free for that period. */
export const GET = route({ params: BranchParams, query: FreeTablesQuery }, ({ supabase, params, query }) =>
  freeTables(supabase, params.branchId, query.startsAt, query.minutes),
);
