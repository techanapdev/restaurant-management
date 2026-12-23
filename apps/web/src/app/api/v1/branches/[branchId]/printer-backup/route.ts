import { route } from "@/lib/api/route";
import { BranchParams, PrinterBackupBody } from "@/modules/printing/schema";
import { setPrinterBackup } from "@/modules/printing/server/printing-service";

/** PUT /api/v1/branches/:branchId/printer-backup — which printer takes over when this one fails (null: none). */
export const PUT = route({ params: BranchParams, body: PrinterBackupBody }, ({ supabase, params, body }) =>
  setPrinterBackup(supabase, params.branchId, body),
);
