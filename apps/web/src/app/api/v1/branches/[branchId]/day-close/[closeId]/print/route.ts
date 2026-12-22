import { route } from "@/lib/api/route";
import { CloseParams, PrintBody } from "@/modules/day-close/schema";
import { printZReport } from "@/modules/day-close/server/day-close-service";

/** POST /api/v1/branches/:branchId/day-close/:closeId/print — queue the Z-report on the receipt printer. */
export const POST = route({ params: CloseParams, body: PrintBody }, ({ supabase, params, body }) =>
  printZReport(supabase, params.closeId, body.text),
);
