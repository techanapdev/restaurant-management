import { bridgeKey, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { bridgeChannel } from "@/modules/printing/server/printing-service";

const limit = (request: Request) => [{ bucket: "print_bridge" as const, key: bridgeKey(request.headers) }];

/** POST /api/v1/print-bridge/channel — where the shop's print bridge listens for new slips (Bearer token). */
export const POST = withRateLimit(limit, publicRoute({}, ({ supabase, headers }) => bridgeChannel(supabase, headers)));
