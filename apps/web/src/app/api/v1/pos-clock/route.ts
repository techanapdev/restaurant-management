import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { PinLoginBody } from "@/modules/pos-access/schema";
import { checkPin } from "@/modules/pos-access/server/pos-access-service";
import { clock } from "@/modules/shifts/server/shift-service";

const limit = (request: Request) => [{ bucket: "pos_login_ip" as const, key: requestIp(request.headers) }];

/** POST /api/v1/pos-clock — clock in or out by PIN on a registered device, without signing in. Wrong PINs count toward the same lockout. */
export const POST = withRateLimit(limit, publicRoute({ body: PinLoginBody }, async ({ body }) => {
  await checkPin(body);
  return clock(body.userId);
}));
