import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { ScanCodeBody, TenantParams } from "@/modules/line/schema";
import { newScanCode } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/scan-code — a short-lived code for the member to show at the counter. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_member_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: ScanCodeBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => newScanCode(params.tenantId, body)),
);
