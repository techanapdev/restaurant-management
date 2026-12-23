import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { AvailabilityQuery, BranchParams } from "@/modules/reservations/schema";
import { availability } from "@/modules/reservations/server/booking-service";

/** GET /api/v1/book/:branchId/availability?date&party — public: times with a free table. No personal data. */
export const GET = withRateLimit(
  (request) => [{ bucket: "booking_read_ip", key: requestIp(request.headers) }],
  publicRoute({ params: BranchParams, query: AvailabilityQuery }, ({ params, query }) =>
    availability(params.branchId, query.date, query.party)),
);
