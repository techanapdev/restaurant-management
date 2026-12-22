/**
 * Provider-neutral error reporting for the server.
 *
 * Always: one JSON line on stderr (Vercel keeps it in the function logs).
 * When configured, also:
 *   SENTRY_DSN          → a Sentry project, over HTTP (no SDK)
 *   ERROR_WEBHOOK_URL   → POST of the event as JSON (+ `text` for chat webhooks);
 *                         ERROR_WEBHOOK_TOKEN, if set, goes in `Authorization: Bearer`.
 *
 * Events are built by `@rm/platform/observability` from an allowlist: no cookies,
 * headers, request bodies, names, phones or emails ever leave the process.
 * Reporting never throws and gives up after a few seconds.
 */
import { buildErrorEvent, parseSentryDsn, sentryEnvelope, summarize, type ErrorEvent, type ErrorInput } from "@rm/platform/observability";

export type ReportInput = Omit<ErrorInput, "eventId" | "now" | "environment" | "release">;

const SEND_TIMEOUT_MS = 3000;

export async function reportError(input: ReportInput): Promise<ErrorEvent | null> {
  let event: ErrorEvent;
  try {
    event = buildErrorEvent({
      ...input,
      eventId: crypto.randomUUID(),
      now: new Date(),
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
      release: process.env.VERCEL_GIT_COMMIT_SHA,
    });
  } catch {
    return null;
  }
  console.error(JSON.stringify(event));
  await Promise.all([sendToSentry(event), sendToWebhook(event)]);
  return event;
}

async function sendToSentry(event: ErrorEvent) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const target = parseSentryDsn(dsn);
  if (!target) return warn("SENTRY_DSN is not a valid DSN");
  await send(target.url, sentryEnvelope(event, target.dsn), {
    "content-type": "application/x-sentry-envelope",
    "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=rm-web/1`,
  });
}

async function sendToWebhook(event: ErrorEvent) {
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  const token = process.env.ERROR_WEBHOOK_TOKEN;
  await send(url, JSON.stringify({ text: summarize(event), event }), {
    "content-type": "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });
}

async function send(url: string, body: string, headers: Record<string, string>) {
  try {
    const res = await fetch(url, { method: "POST", body, headers, signal: AbortSignal.timeout(SEND_TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) warn(`error report refused: HTTP ${res.status}`);
  } catch {
    warn("error report not sent (network or timeout)");
  }
}

// Never log the URL: a webhook URL is itself a secret.
const warn = (message: string) => console.warn(JSON.stringify({ level: "warn", message }));
