import "server-only";
import { bearerToken } from "@rm/platform/rate-limit";
import { keyHash } from "@/lib/webhooks/key-hash";
import { requestIp, withRateLimit, type RateCheck } from "./rate-limit";

/** Limits for endpoints other systems call with an API key. The key itself is never stored, not even here. */
const checks = (request: Request): RateCheck[] => {
  const key = bearerToken(request.headers.get("authorization"));
  const ip: RateCheck = { bucket: "open_api_ip", key: requestIp(request.headers) };
  return key ? [ip, { bucket: "open_api_key", key: keyHash(key) }] : [ip];
};

export const withOpenApiLimit = <S>(handler: (request: Request, segment: S) => Promise<Response>) => withRateLimit(checks, handler);
