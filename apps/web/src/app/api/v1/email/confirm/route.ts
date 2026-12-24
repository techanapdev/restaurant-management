import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { TokenBody } from "@/modules/email-news/schema";
import { confirmAddress } from "@/modules/email-news/server/email-news-service";

/** POST /api/v1/email/confirm — the button behind the link in a confirmation email. The token is in the body, not the address. */
export const POST = withRateLimit(
  (request) => [{ bucket: "email_link_ip", key: requestIp(request.headers) }],
  publicRoute({ body: TokenBody, maxBodyBytes: 1024 }, ({ body }) => confirmAddress(body.token)),
);
