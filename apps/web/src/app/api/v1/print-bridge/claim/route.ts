import { bridgeKey, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { bridgeClaim } from "@/modules/printing/server/printing-service";

const limit = (request: Request) => [{ bucket: "print_bridge" as const, key: bridgeKey(request.headers) }];

/**
 * POST /api/v1/print-bridge/claim — for the shop's print bridge (Authorization:
 * Bearer <token>). Hands out its branch's waiting jobs and marks them printing.
 */
export const POST = withRateLimit(limit, publicRoute({}, ({ supabase, headers }) => bridgeClaim(supabase, headers)));
