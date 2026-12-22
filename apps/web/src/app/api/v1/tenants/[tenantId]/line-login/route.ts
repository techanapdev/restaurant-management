import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { LineLoginBody, TenantParams } from "@/modules/members/schema";
import { loginWithLine } from "@/modules/members/server/line-login";

/**
 * POST /api/v1/tenants/:tenantId/line-login — from the shop's LIFF app: verify the
 * customer's LINE ID token with LINE and record them (name, LINE picture).
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: LineLoginBody }, ({ params, body }) => loginWithLine(params.tenantId, body.idToken)),
);
