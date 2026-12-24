import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { TokenBody } from "@/modules/email-news/schema";
import { unsubscribe } from "@/modules/email-news/server/email-news-service";

/** POST /api/v1/email/unsubscribe — the button on the "stop" page. */
export const POST = withRateLimit(
  (request) => [{ bucket: "email_link_ip", key: requestIp(request.headers) }],
  publicRoute({ body: TokenBody, maxBodyBytes: 1024 }, ({ body }) => unsubscribe(body.token)),
);
