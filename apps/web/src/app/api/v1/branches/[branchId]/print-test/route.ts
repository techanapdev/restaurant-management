import { route } from "@/lib/api/route";
import { BranchParams, TestPrintBody } from "@/modules/printing/schema";
import { printTestPage } from "@/modules/printing/server/printing-service";

/** POST /api/v1/branches/:branchId/print-test — a test page on a station's printer, or the receipt printer (null). */
export const POST = route({ params: BranchParams, body: TestPrintBody }, ({ supabase, params, body }) =>
  printTestPage(supabase, params.branchId, body.stationId),
);
