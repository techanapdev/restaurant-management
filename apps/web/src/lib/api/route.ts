import "server-only";
import { unstable_rethrow } from "next/navigation";
import { after, connection, NextResponse } from "next/server";
import { z } from "zod";
import { isSameOriginWrite } from "@rm/platform/http";
import { reportError } from "@/lib/observability/report-error";
import { createClient } from "@/lib/supabase/server";
import { ApiError, fromDatabaseError, type ApiErrorBody } from "./errors";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface RouteContext<P, Q, B, U = { id: string; email: string }> {
  params: P;
  query: Q;
  body: B;
  user: U;
  supabase: Supabase;
  requestId: string;
  /** Request headers, e.g. a device's bearer token (cookies go through `supabase`). */
  headers: Headers;
}

interface RouteOptions<P, Q, B> {
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  /** Max JSON body size in bytes (default 256 KiB). */
  maxBodyBytes?: number;
}

type Handler = (request: Request, segment: { params: Promise<Record<string, string | string[] | undefined>> }) => Promise<Response>;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Build a Route Handler with the standard pipeline:
 * auth → same-origin check (writes) → JSON/size checks → zod validation →
 * handler → `{ data }` envelope. Errors become `{ error }` with a proper status.
 */
export function route<P = Record<string, never>, Q = Record<string, never>, B = undefined>(
  options: RouteOptions<P, Q, B>,
  handler: (ctx: RouteContext<P, Q, B>) => Promise<unknown>,
): Handler {
  return build(options, true, handler as (ctx: RouteContext<P, Q, B, unknown>) => Promise<unknown>);
}

/**
 * Same pipeline without requiring sign-in, for customer-facing endpoints
 * (QR ordering). Database functions behind them must do their own checks
 * and be granted to `anon` explicitly.
 */
export function publicRoute<P = Record<string, never>, Q = Record<string, never>, B = undefined>(
  options: RouteOptions<P, Q, B>,
  handler: (ctx: RouteContext<P, Q, B, { id: string; email: string } | null>) => Promise<unknown>,
): Handler {
  return build(options, false, handler as (ctx: RouteContext<P, Q, B, unknown>) => Promise<unknown>);
}

function build<P, Q, B>(
  options: RouteOptions<P, Q, B>,
  requireUser: boolean,
  handler: (ctx: RouteContext<P, Q, B, unknown>) => Promise<unknown>,
): Handler {
  return async (request, segment) => {
    // API responses are per-user: never prerender or cache them.
    await connection();
    const requestId = crypto.randomUUID();
    try {
      if (!SAFE_METHODS.has(request.method)) assertSameOrigin(request);

      const supabase = await createClient();
      const { data: auth } = await supabase.auth.getClaims();
      const user = auth?.claims
        ? { id: auth.claims.sub, email: (auth.claims.email as string | undefined) ?? "" }
        : null;
      if (requireUser && !user) throw new ApiError(401, "unauthenticated", "กรุณาเข้าสู่ระบบ");

      const params = parse(options.params, await segment.params, "params") as P;
      const query = parse(options.query, Object.fromEntries(new URL(request.url).searchParams), "query") as Q;
      const body = options.body
        ? (parse(options.body, await readJson(request, options.maxBodyBytes ?? 256 * 1024), "body") as B)
        : (undefined as B);

      const data = await handler({ params, query, body, user, supabase, requestId, headers: request.headers });
      return json({ data }, 200, requestId);
    } catch (err) {
      unstable_rethrow(err); // let Next.js control-flow errors through
      return errorResponse(err, requestId, request);
    }
  };
}

function assertSameOrigin(request: Request) {
  if (!isSameOriginWrite((name) => request.headers.get(name))) {
    throw new ApiError(403, "forbidden", "cross-site request refused");
  }
}

async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "ต้องส่งข้อมูลเป็น JSON");
  }
  // Refuse a declared oversize body before reading it; the byte count below covers chunked bodies.
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) {
    throw new ApiError(413, "payload_too_large", "ข้อมูลใหญ่เกินกำหนด");
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new ApiError(413, "payload_too_large", "ข้อมูลใหญ่เกินกำหนด");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "bad_request", "JSON ไม่ถูกต้อง");
  }
}

function parse<T>(schema: z.ZodType<T> | undefined, input: unknown, where: string): T | Record<string, never> {
  if (!schema) return {};
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ApiError(
    400,
    "bad_request",
    "ข้อมูลไม่ถูกต้อง",
    result.error.issues.map((i) => ({ path: [where, ...i.path.map(String)].join("."), message: i.message })),
  );
}

function errorResponse(err: unknown, requestId: string, request: Request) {
  const apiError =
    err instanceof ApiError
      ? err
      : isDatabaseError(err)
        ? fromDatabaseError(err)
        : new ApiError(500, "internal_error", "ระบบขัดข้อง กรุณาลองใหม่");
  if (apiError.status >= 500) {
    // Logged and sent to the error tracker after the response, so it never slows it down.
    const path = new URL(request.url).pathname;
    after(() => reportError({ error: err, source: "api", requestId, method: request.method, path }));
  }
  const body: ApiErrorBody = { code: apiError.code, message: apiError.message, requestId };
  if (apiError.issues) body.issues = apiError.issues;
  return json({ error: body }, apiError.status, requestId);
}

const isDatabaseError = (e: unknown): e is { code: string; message: string } =>
  typeof e === "object" && e !== null && "code" in e && typeof (e as { code: unknown }).code === "string";

function json(payload: unknown, status: number, requestId: string) {
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store", "X-Request-Id": requestId },
  });
}

/** Throw the PostgREST error if present, else return data. Keeps services terse. */
export function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data;
}

/** Like unwrap, for queries returning rows: never null. */
export function rows<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error) throw result.error;
  return result.data ?? [];
}
