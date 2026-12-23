import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { TokenParams } from "@/modules/reservations/schema";
import { bookingByToken, cancelByToken } from "@/modules/reservations/server/booking-service";

/** GET /api/v1/book/r/:token — public: the booking behind a customer's link. */
export const GET = withRateLimit(
  (request) => [{ bucket: "booking_read_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams }, ({ params }) => bookingByToken(params.token)),
);

/** DELETE /api/v1/book/r/:token — public: the customer cancels their booking before its time. */
export const DELETE = withRateLimit(
  (request) => [{ bucket: "booking_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams }, ({ params }) => cancelByToken(params.token)),
);
