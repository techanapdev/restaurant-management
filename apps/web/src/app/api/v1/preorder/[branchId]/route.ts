import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { BranchParams, PlacePreorderBody } from "@/modules/preorder/schema";
import { getMenu, place } from "@/modules/preorder/server/public-service";

/** GET /api/v1/preorder/:branchId — public: the menu, ways to receive it and free times. No personal data. */
export const GET = withRateLimit(
  (request) => [{ bucket: "preorder_read_ip", key: requestIp(request.headers) }],
  publicRoute({ params: BranchParams }, ({ params }) => getMenu(params.branchId)),
);

/** POST /api/v1/preorder/:branchId — public: order ahead. Rate limited per IP here and per phone in the service. */
export const POST = withRateLimit(
  (request) => [{ bucket: "preorder_ip", key: requestIp(request.headers) }],
  publicRoute({ params: BranchParams, body: PlacePreorderBody }, ({ params, body }) => place(params.branchId, body)),
);
