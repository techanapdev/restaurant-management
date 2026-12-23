import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { JoinBody, TenantParams } from "@/modules/line/schema";
import { joinWithLine } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/join — become a member with LINE (privacy notice agreed), optionally with a phone and an invitation. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: JoinBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => joinWithLine(params.tenantId, body)),
);
