import "server-only";
import { connection, NextResponse } from "next/server";
import { bearerToken, clientIp, longestWait, RATE_LIMITS, tooManyMessage, type RateCheck } from "@rm/platform/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ApiErrorBody } from "./errors";

/**
 * Rate limits shared by every server instance: each check counts one hit in
 * Postgres (public.rate_limit_hit, service role only) under its bucket's limit
 * from @rm/platform/rate-limit. If the counter can't be reached we let the
 * request through and log it: a database hiccup must not lock everyone out.
 */
export type { RateCheck };

/** Seconds to wait before trying again; 0 when every check is under its limit. */
export async function rateLimitWait(checks: readonly RateCheck[]): Promise<number> {
  if (checks.length === 0) return 0;
  try {
    const db = createAdminClient();
    const waits = await Promise.all(
      checks.map(async ({ bucket, key }) => {
        const { limit, windowSeconds } = RATE_LIMITS[bucket];
        const { data, error } = await db.rpc("rate_limit_hit", {
          p_bucket: bucket, p_key: key, p_limit: limit, p_window_seconds: windowSeconds,
        });
        if (error) throw error;
        return data ?? 0;
      }),
    );
    return longestWait(waits);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", event: "rate_limit_unavailable", error: describe(err) }));
    return 0;
  }
}

/** The client's IP from the proxy headers. */
export const requestIp = (headers: Headers) => clientIp((name) => headers.get(name));

/** The print bridge's token, or its IP when it sent none (the route then refuses it). */
export const bridgeKey = (headers: Headers) => bearerToken(headers.get("authorization")) ?? `ip:${requestIp(headers)}`;

/** 429 in the API's error envelope, with Retry-After. */
export function tooManyRequests(retryAfterSeconds: number) {
  const requestId = crypto.randomUUID();
  const error: ApiErrorBody = { code: "rate_limited", message: tooManyMessage(retryAfterSeconds), requestId };
  return NextResponse.json(
    { error },
    {
      status: 429,
      headers: { "Cache-Control": "no-store", "X-Request-Id": requestId, "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) },
    },
  );
}

/**
 * Wrap a Route Handler (usually one built with `route()`/`publicRoute()`) so it
 * answers 429 once any of the request's checks is over its limit.
 */
export function withRateLimit<S>(
  checks: (request: Request) => RateCheck[],
  handler: (request: Request, segment: S) => Promise<Response>,
): (request: Request, segment: S) => Promise<Response> {
  return async (request, segment) => {
    await connection(); // per-request: never prerendered
    const wait = await rateLimitWait(checks(request));
    return wait > 0 ? tooManyRequests(wait) : handler(request, segment);
  };
}

const describe = (e: unknown) => (e instanceof Error ? { name: e.name, message: e.message } : e);
