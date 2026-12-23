import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { ProfileBody, TenantParams } from "@/modules/line/schema";
import { saveProfile } from "@/modules/line/server/member-service";

/** PUT /api/v1/tenants/:tenantId/line/profile — a member sets or clears their birthday, gender and email. */
export const PUT = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: ProfileBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => saveProfile(params.tenantId, body)),
);
