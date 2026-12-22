import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { PinLoginBody } from "@/modules/pos-access/schema";
import { pinLogin } from "@/modules/pos-access/server/pos-access-service";

const limit = (request: Request) => [{ bucket: "pos_login_ip" as const, key: requestIp(request.headers) }];

/**
 * POST /api/v1/pos-login — PIN sign-in. Works only from a device registered to
 * the branch (httpOnly cookie); wrong PINs count toward a 5-minute lockout.
 */
export const POST = withRateLimit(limit, publicRoute({ body: PinLoginBody }, ({ supabase, body }) => pinLogin(supabase, body)));
