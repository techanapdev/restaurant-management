import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { MeBody, TenantParams } from "@/modules/line/schema";
import { getMe } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/me — from the shop's LIFF page: the member behind a LINE ID token, or null. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: MeBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => getMe(params.tenantId, body.idToken)),
);
