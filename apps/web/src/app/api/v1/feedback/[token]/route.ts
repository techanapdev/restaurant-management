import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { AnswerBody, TokenParams } from "@/modules/feedback/schema";
import { answer, getFeedbackPage } from "@/modules/feedback/server/public-service";

/** GET /api/v1/feedback/:token — public: the shop behind a receipt's rating code, and whether it can still be answered. */
export const GET = withRateLimit(
  (request) => [{ bucket: "feedback_read_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams }, ({ params }) => getFeedbackPage(params.token)),
);

/** POST /api/v1/feedback/:token — public: rate the meal, once. */
export const POST = withRateLimit(
  (request) => [{ bucket: "feedback_ip", key: requestIp(request.headers) }],
  publicRoute({ params: TokenParams, body: AnswerBody }, ({ params, body }) => answer(params.token, body)),
);
