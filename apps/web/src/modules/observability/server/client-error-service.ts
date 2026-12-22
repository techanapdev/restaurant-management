import "server-only";
import { reportError } from "@/lib/observability/report-error";
import type { ClientErrorBody } from "../schema";

// Anyone can call this endpoint, so cap how much it can push to the tracker.
// Per server instance: a rough guard against floods, not exact accounting.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
let windowStart = 0;
let count = 0;

function allowed(now: number) {
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    count = 0;
  }
  return ++count <= MAX_PER_WINDOW;
}

/** Report a browser error. Dropped silently over the limit: the page must not care. */
export async function recordClientError(body: ClientErrorBody, requestId: string) {
  if (!allowed(Date.now())) return { received: false };
  const error = Object.assign(new Error(body.message), { name: body.name ?? "Error", stack: body.stack, digest: body.digest });
  // The stack's first line repeats the message; keep that shape for the scrubber.
  if (body.stack && !body.stack.startsWith(error.name)) error.stack = `${error.name}: ${body.message}\n${body.stack}`;
  await reportError({ error, source: "client", requestId, path: body.path });
  return { received: true };
}
