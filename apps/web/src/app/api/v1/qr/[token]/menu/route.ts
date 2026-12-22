import { qrChecks } from "@rm/platform/rate-limit";
import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { QrParams } from "@/modules/qr-order/schema";
import { getQrMenu } from "@/modules/qr-order/server/qr-service";

const limit = (request: Request) => qrChecks(requestIp(request.headers), new URL(request.url).pathname);

/** GET /api/v1/qr/:token/menu — public: the table's menu and whether ordering is open. */
export const GET = withRateLimit(limit, publicRoute({ params: QrParams }, ({ supabase, params }) => getQrMenu(supabase, params.token)));
