import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { TokenParams } from "@/modules/preorder/schema";
import { byToken, cancelByToken } from "@/modules/preorder/server/public-service";

/** GET /api/v1/preorder/r/:token — public: the order behind a customer's link. */
export const GET = withRateLimit(
  (request) => [{ bucket: "preorder_read_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams }, ({ params }) => byToken(params.token)),
);

/** DELETE /api/v1/preorder/r/:token — public: the customer cancels before the kitchen starts. */
export const DELETE = withRateLimit(
  (request) => [{ bucket: "preorder_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams }, ({ params }) => cancelByToken(params.token)),
);
