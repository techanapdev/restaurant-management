import { route } from "@/lib/api/route";
import { SessionParams } from "@/modules/table-qr/schema";
import { getSessionQr, rotateSessionQr } from "@/modules/table-qr/server/table-qr-service";

/** GET /api/v1/table-sessions/:sessionId/qr — which QR the branch uses, and this visit's code. */
export const GET = route({ params: SessionParams }, ({ supabase, params }) => getSessionQr(supabase, params.sessionId));

/** POST /api/v1/table-sessions/:sessionId/qr — a new code for the visit; earlier ones stop working. */
export const POST = route({ params: SessionParams }, ({ supabase, params }) => rotateSessionQr(supabase, params.sessionId));
