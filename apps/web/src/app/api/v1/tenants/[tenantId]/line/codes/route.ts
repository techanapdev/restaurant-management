import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { SaveCodeBody, TenantParams } from "@/modules/line/schema";
import { saveCode } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/codes — a member keeps a promotion code. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_member_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: SaveCodeBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => saveCode(params.tenantId, body)),
);
