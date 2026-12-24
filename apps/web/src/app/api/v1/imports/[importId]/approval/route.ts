import { route } from "@/lib/api/route";
import { ApproveImportBody, ImportParams } from "@/modules/imports/schema";
import { approveImport } from "@/modules/imports/server/import-service";

/** POST /api/v1/imports/:importId/approval — the owner allows this preview, members separately. */
export const POST = route({ params: ImportParams, body: ApproveImportBody }, ({ supabase, params, body }) =>
  approveImport(supabase, params.importId, body));
