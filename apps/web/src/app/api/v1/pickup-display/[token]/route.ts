import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { DisplayParams } from "@/modules/pickup/schema";
import { getPickupDisplay } from "@/modules/pickup/server/pickup-service";

/** GET /api/v1/pickup-display/:token — public: the numbers on a branch's customer screen. */
export const GET = withRateLimit(
  (request) => [{ bucket: "pickup_screen_ip", key: requestIp(request.headers) }],
  publicRoute({ params: DisplayParams }, ({ supabase, params }) => getPickupDisplay(supabase, params.token)),
);
