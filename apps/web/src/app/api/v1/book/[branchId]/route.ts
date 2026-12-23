import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { BranchParams, OnlineBookingBody } from "@/modules/reservations/schema";
import { bookOnline } from "@/modules/reservations/server/booking-service";

/**
 * POST /api/v1/book/:branchId — public: book a table. Rate limited per IP here and per
 * phone in the service; the database applies the shop's rules and prevents double booking.
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "booking_ip", key: requestIp(request.headers) }],
  publicRoute({ params: BranchParams, body: OnlineBookingBody }, ({ params, body }) => bookOnline(params.branchId, body)),
);
