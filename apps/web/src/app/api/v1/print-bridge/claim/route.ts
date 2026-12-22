import { publicRoute } from "@/lib/api/route";
import { bridgeClaim } from "@/modules/printing/server/printing-service";

/**
 * POST /api/v1/print-bridge/claim — for the shop's print bridge (Authorization:
 * Bearer <token>). Hands out its branch's waiting jobs and marks them printing.
 */
export const POST = publicRoute({}, ({ supabase, headers }) => bridgeClaim(supabase, headers));
