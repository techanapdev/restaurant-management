import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { EmailNewsBody, TenantParams } from "@/modules/line/schema";
import { setEmailNews } from "@/modules/line/server/member-service";

/** PUT /api/v1/tenants/:tenantId/line/email-news — a member asks for news by email (a confirmation link is sent) or stops it. */
export const PUT = withRateLimit(
  (request) => [{ bucket: "line_login_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: EmailNewsBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => setEmailNews(params.tenantId, body)),
);
