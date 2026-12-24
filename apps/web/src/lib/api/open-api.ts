import "server-only";
import { bearerToken } from "@rm/platform/rate-limit";
import { keyHash } from "@/lib/webhooks/key-hash";
import { requestIp, withRateLimit, type RateCheck } from "./rate-limit";

/** Limits for endpoints other systems call with an API key. The key itself is never stored, not even here. */
const checks = (ipBucket: RateCheck["bucket"]) => (request: Request): RateCheck[] => {
  const key = bearerToken(request.headers.get("authorization"));
  const ip: RateCheck = { bucket: ipBucket, key: requestIp(request.headers) };
  return key ? [ip, { bucket: "open_api_key", key: keyHash(key) }] : [ip];
};

export const withOpenApiLimit = <S>(handler: (request: Request, segment: S) => Promise<Response>, ipBucket: RateCheck["bucket"] = "open_api_ip") => withRateLimit(checks(ipBucket), handler);
