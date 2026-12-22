import type { Instrumentation } from "next";
import { reportError } from "@/lib/observability/report-error";

/**
 * Server errors Next.js catches (Server Components, Server Actions, proxy, and
 * Route Handlers that throw past `route()`). API errors that `route()` turns into
 * a 500 are reported there instead, with their X-Request-Id.
 *
 * Only the method, route pattern and scrubbed error are passed on; the request
 * headers Next.js hands us (cookies, auth) are deliberately ignored.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  await reportError({
    error,
    source: "server",
    method: request.method,
    path: request.path,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
