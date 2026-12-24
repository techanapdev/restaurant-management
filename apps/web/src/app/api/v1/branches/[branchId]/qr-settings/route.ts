import { route } from "@/lib/api/route";
import { BranchParams, QrSettingsBody } from "@/modules/table-qr/schema";
import { getBranchQr, setBranchQr } from "@/modules/table-qr/server/table-qr-service";

/** GET /api/v1/branches/:branchId/qr-settings — the branch's ordering QR and its table stickers (branch.settings). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => getBranchQr(supabase, params.branchId));

/** PUT /api/v1/branches/:branchId/qr-settings — on/off, which kind, automatic printing, confirming first orders. */
export const PUT = route({ params: BranchParams, body: QrSettingsBody }, ({ supabase, params, body }) => setBranchQr(supabase, params.branchId, body));
