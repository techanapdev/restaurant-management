import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { BookingParams, MeBody } from "@/modules/line/schema";
import { cancelBooking } from "@/modules/line/server/member-service";

/** POST /api/v1/tenants/:tenantId/line/bookings/:bookingId/cancel — a member cancels their own booking. */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_member_ip", key: requestIp(request.headers) }],
  publicRoute({ params: BookingParams, body: MeBody, maxBodyBytes: 8 * 1024 }, ({ params, body }) => cancelBooking(params.tenantId, params.bookingId, body.idToken)),
);
