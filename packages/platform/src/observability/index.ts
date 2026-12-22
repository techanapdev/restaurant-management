/**
 * Error events for any tracker (Sentry, a webhook, plain logs), built from an
 * allowlist of fields so cookies, headers and request bodies can never leak.
 * Free text (messages, stacks) is scrubbed of emails, phone numbers, tokens and
 * long secrets; paths lose their query string and secret link tokens.
 *
 * Pure functions: the app's reporter (apps/web/src/lib/observability) does the I/O.
 */

export type ErrorSource = 'server' | 'api' | 'client';

export interface ErrorEvent {
  eventId: string;
  timestamp: string;
  level: 'error';
  source: ErrorSource;
  name: string;
  message: string;
  stack?: string;
  digest?: string;
  /** Postgres / PostgREST error code (`42P01`, `PGRST301`). */
  code?: string;
  requestId?: string;
  method?: string;
  /** Route pattern when known (`/q/[token]`), else the scrubbed path. */
  route?: string;
  routeType?: string;
  environment?: string;
  release?: string;
}

export interface ErrorInput {
  error: unknown;
  source: ErrorSource;
  eventId: string;
  now: Date;
  requestId?: string;
  method?: string;
  path?: string;
  routePath?: string;
  routeType?: string;
  environment?: string;
  release?: string;
}

const MAX_MESSAGE = 500;
const MAX_STACK_LINES = 15;
const MAX_LINE = 300;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// Bearer tokens, JWTs, Supabase keys and other long opaque strings.
const BEARER = /\bbearer\s+[\w.~+/=-]+/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const SB_KEY = /\bsb_(?:secret|publishable)_[\w-]+/g;
const KEY_VALUE = /\b(password|passwd|pwd|pin|secret|token|api[_-]?key|authorization|cookie)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi;
// Thai phones (0x-xxx-xxxx, +66 x xxxx xxxx) and any other run of 9+ digits (cards, ids).
const PHONE = /(?:\+?66[\s-]?|\b0)\d(?:[\s-]?\d){7,8}\b/g;
const LONG_DIGITS = /\b\d(?:[\s-]?\d){8,}\b/g;
const LONG_SECRET = /\b[A-Za-z0-9_-]{40,}\b/g;

/** Remove personal data and secrets from free text, and cap its length. */
export function scrubText(text: string, max = MAX_MESSAGE): string {
  const out = text
    .replace(JWT, '[jwt]')
    .replace(BEARER, 'Bearer [redacted]')
    .replace(SB_KEY, '[key]')
    .replace(KEY_VALUE, (_m, k: string, sep: string) => `${k}${sep}[redacted]`)
    .replace(EMAIL, '[email]')
    .replace(PHONE, '[phone]')
    .replace(LONG_DIGITS, '[number]')
    .replace(LONG_SECRET, '[secret]');
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

// Path segments after these prefixes are secret link tokens (QR table, invitation).
const TOKEN_PREFIXES = ['q', 'invite'];

/** Drop the query string and fragment, and blank out secret link tokens. */
export function scrubPath(path: string): string {
  const bare = path.split(/[?#]/, 1)[0] ?? '';
  const parts = bare.split('/');
  for (let i = 1; i < parts.length; i++) {
    if (TOKEN_PREFIXES.includes(parts[i - 1] ?? '') && parts[i]) parts[i] = '[token]';
  }
  return scrubText(parts.join('/'), 200);
}

function scrubStack(stack: string): string {
  return stack
    .split('\n')
    .slice(1, MAX_STACK_LINES + 1) // the first line repeats the message
    .map((line) => scrubText(line.trim(), MAX_LINE))
    .join('\n');
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);

/** Build the event: only the fields listed here ever leave the process. */
export function buildErrorEvent(input: ErrorInput): ErrorEvent {
  const err = input.error;
  const isError = err instanceof Error;
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : {};
  const rawMessage = isError ? err.message : typeof err === 'string' ? err : typeof obj.message === 'string' ? obj.message : 'Unknown error';
  const event: ErrorEvent = {
    eventId: input.eventId,
    timestamp: input.now.toISOString(),
    level: 'error',
    source: input.source,
    name: scrubText(isError ? err.name : (str(obj.name, 80) ?? 'Error'), 80),
    message: scrubText(rawMessage),
  };
  const stack = isError ? err.stack : undefined;
  if (stack) event.stack = scrubStack(stack);
  const digest = str(obj.digest, 64);
  if (digest) event.digest = scrubText(digest, 64);
  const code = str(obj.code, 16);
  if (code && /^[A-Z0-9_]+$/i.test(code)) event.code = code;
  if (input.requestId) event.requestId = input.requestId.slice(0, 64);
  if (input.method) event.method = input.method.toUpperCase().slice(0, 10);
  const route = input.routePath ? scrubPath(input.routePath) : input.path ? scrubPath(input.path) : undefined;
  if (route) event.route = route;
  if (input.routeType) event.routeType = input.routeType.slice(0, 20);
  if (input.environment) event.environment = input.environment.slice(0, 40);
  if (input.release) event.release = input.release.slice(0, 64);
  return event;
}

/** One line for chat webhooks (Slack/Discord/LINE Notify style `text`). */
export function summarize(event: ErrorEvent): string {
  const where = [event.method, event.route].filter(Boolean).join(' ');
  const ref = event.requestId ?? event.digest ?? event.eventId;
  return `[${event.environment ?? 'app'}] ${event.source} error${where ? ` at ${where}` : ''}: ${event.name}: ${event.message} (ref ${ref})`;
}

export interface SentryTarget {
  url: string;
  publicKey: string;
  dsn: string;
}

/** Parse `https://<key>@<host>[/<path>]/<project>`; null when malformed. */
export function parseSentryDsn(dsn: string): SentryTarget | null {
  let u: URL;
  try {
    u = new URL(dsn);
  } catch {
    return null;
  }
  const segments = u.pathname.split('/').filter(Boolean);
  const project = segments.pop();
  if (!u.username || !project || !/^\d+$/.test(project) || (u.protocol !== 'https:' && u.protocol !== 'http:')) return null;
  const prefix = segments.length ? `/${segments.join('/')}` : '';
  return { url: `${u.protocol}//${u.host}${prefix}/api/${project}/envelope/`, publicKey: u.username, dsn };
}

/**
 * A Sentry envelope with one event, without the SDK. Only the scrubbed event
 * goes in: no user, no request headers, no cookies.
 */
export function sentryEnvelope(event: ErrorEvent, dsn: string): string {
  const id = event.eventId.replace(/-/g, '');
  const frames = event.stack
    ? event.stack.split('\n').reverse().map((line) => ({ function: line.replace(/^at\s+/, '') }))
    : undefined;
  const payload = {
    event_id: id,
    timestamp: event.timestamp,
    platform: 'javascript',
    level: 'error',
    environment: event.environment,
    release: event.release,
    transaction: event.route,
    tags: {
      source: event.source,
      ...(event.routeType ? { route_type: event.routeType } : {}),
      ...(event.requestId ? { request_id: event.requestId } : {}),
      ...(event.digest ? { digest: event.digest } : {}),
      ...(event.code ? { code: event.code } : {}),
    },
    exception: { values: [{ type: event.name, value: event.message, ...(frames ? { stacktrace: { frames } } : {}) }] },
  };
  return [
    JSON.stringify({ event_id: id, sent_at: event.timestamp, dsn }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(payload),
  ].join('\n');
}
