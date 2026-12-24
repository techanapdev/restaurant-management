import { route } from "@/lib/api/route";
import { SessionParams } from "@/modules/table-qr/schema";
import { printSessionQr } from "@/modules/table-qr/server/table-qr-service";

/** POST /api/v1/table-sessions/:sessionId/qr/print — print this visit's code on the receipt printer. */
export const POST = route({ params: SessionParams }, ({ supabase, params }) => printSessionQr(supabase, params.sessionId));
