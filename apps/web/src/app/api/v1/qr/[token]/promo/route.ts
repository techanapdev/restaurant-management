import { qrChecks, qrPromoChecks } from "@rm/platform/rate-limit";
import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { QrParams, QrPromoBody } from "@/modules/qr-order/schema";
import { getQrPromo, setQrPromoCode } from "@/modules/qr-order/server/qr-service";

/** GET /api/v1/qr/:token/promo — public: the promotion code this table entered, if any. */
export const GET = withRateLimit(
  (request) => qrChecks(requestIp(request.headers), new URL(request.url).pathname),
  publicRoute({ params: QrParams }, ({ supabase, params }) => getQrPromo(supabase, params.token)),
);

/** PUT /api/v1/qr/:token/promo — public: enter a code (null takes it off). Staff apply it at checkout. */
export const PUT = withRateLimit(
  (request) => qrPromoChecks(requestIp(request.headers), new URL(request.url).pathname),
  publicRoute({ params: QrParams, body: QrPromoBody, maxBodyBytes: 1024 }, ({ supabase, params, body }) =>
    setQrPromoCode(supabase, params.token, body.code)),
);
