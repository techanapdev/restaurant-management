import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { ConsentBody, TenantParams } from "@/modules/line/schema";
import { setMarketing } from "@/modules/line/server/member-service";

/** PUT /api/v1/tenants/:tenantId/line/consent — a member turns news and offers on or off. */
export const PUT = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: ConsentBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) =>
    setMarketing(params.tenantId, body.idToken, body.marketing)),
);
