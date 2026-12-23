import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { AttachBookingBody, TenantParams } from "@/modules/line/schema";
import { attachBooking } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/bookings — the booking they just made becomes theirs (its token proves it). */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_member_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TenantParams, body: AttachBookingBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => attachBooking(params.tenantId, body)),
);
