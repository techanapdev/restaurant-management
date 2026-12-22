import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { PlaceQrOrderBody, QrParams } from "@/modules/qr-order/schema";
import { getQrOrders, placeQrOrder } from "@/modules/qr-order/server/qr-service";

const limit = (request: Request) => [{ bucket: "qr_ip" as const, key: requestIp(request.headers) }];

/** GET /api/v1/qr/:token/orders — public: what this table has ordered and its kitchen status. */
export const GET = withRateLimit(limit, publicRoute({ params: QrParams }, ({ supabase, params }) => getQrOrders(supabase, params.token)));

/** POST /api/v1/qr/:token/orders — public: place a customer order (idempotent by orderId). */
export const POST = withRateLimit(limit, publicRoute({ params: QrParams, body: PlaceQrOrderBody, maxBodyBytes: 32 * 1024 }, ({ supabase, params, body }) =>
  placeQrOrder(supabase, params.token, body),
));
