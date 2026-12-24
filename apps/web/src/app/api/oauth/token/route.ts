import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { answerToken } from "@/modules/connections/server/oauth-service";

/** POST /api/oauth/token — AI apps trade a code or refresh token for tokens (OAuth 2.1, public clients with PKCE). */
export const POST = withRateLimit((request) => [{ bucket: "oauth_token_ip", key: requestIp(request.headers) }], answerToken);
