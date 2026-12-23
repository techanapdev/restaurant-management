import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { ClaimBody, TenantParams } from "@/modules/line/schema";
import { claimInvite } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/claim — a member adds their phone and/or takes up a friend's invitation. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: ClaimBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => claimInvite(params.tenantId, body)),
);
